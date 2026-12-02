package main

import (
	"database/sql"
	"errors"
	"fmt"
	"math"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

type savedInvoiceRequest struct {
	OrderID string `json:"orderId"`
	// Order also supports clients that still send the previous document payload.
	Order struct {
		OrderID string `json:"orderId"`
	} `json:"order"`
	EmailContext *emailContextPayload `json:"emailContext"`
}

var errSavedInvoiceNotFound = errors.New("saved order or customer not found")

func invoiceFromRequest(e *core.RequestEvent) (invoicePayload, error) {
	var request savedInvoiceRequest
	if err := e.BindBody(&request); err != nil {
		return invoicePayload{}, e.BadRequestError("Invalid invoice request.", nil)
	}
	request.OrderID = strings.TrimSpace(firstNonEmpty(request.OrderID, request.Order.OrderID))
	if request.OrderID == "" {
		return invoicePayload{}, e.BadRequestError("Order ID is required.", nil)
	}
	payload, err := loadSavedInvoice(e.App, request)
	if errors.Is(err, errSavedInvoiceNotFound) {
		return invoicePayload{}, e.NotFoundError("Saved order or customer not found.", nil)
	}
	if err != nil {
		return invoicePayload{}, e.InternalServerError("Failed to load the saved invoice.", err)
	}
	return payload, nil
}

func loadSavedInvoice(app core.App, request savedInvoiceRequest) (invoicePayload, error) {
	var payload invoicePayload
	err := app.RunInTransaction(func(tx core.App) error {
		order, err := tx.FindRecordById("orders", request.OrderID)
		if errors.Is(err, sql.ErrNoRows) {
			return errSavedInvoiceNotFound
		}
		if err != nil {
			return err
		}
		if order.GetBool("isDeleted") {
			return errSavedInvoiceNotFound
		}

		customer, err := tx.FindFirstRecordByFilter("customers", "orderId = {:order}", dbx.Params{"order": order.Id})
		if errors.Is(err, sql.ErrNoRows) {
			return errSavedInvoiceNotFound
		}
		if err != nil {
			return err
		}
		payload, err = loadSavedInvoiceItems(tx, order)
		if err != nil {
			return err
		}
		payments, err := findSavedOrderPayments(tx, order.Id)
		if err != nil {
			return fmt.Errorf("load invoice payments: %w", err)
		}
		for _, payment := range payments {
			payload.paidPence += poundsToPence(payment.GetFloat("amount"))
		}
		payload.Customer.ID = customer.Id
		payload.Customer.Title = strings.TrimSpace(customer.GetString("title"))
		payload.Customer.FirstName = strings.TrimSpace(customer.GetString("firstName"))
		payload.Customer.Surname = strings.TrimSpace(customer.GetString("surname"))
		payload.Customer.DisplayName = buildCustomerDisplayNameFromRecords(customer)
		payload.Customer.Email = strings.TrimSpace(customer.GetString("email"))

		orderNo := order.GetFloat("orderNo")
		payload.Order.OrderNo = Number{Val: &orderNo}
		payload.Order.OrderID = order.Id
		payload.Order.RequiredBy = StringDate(strings.TrimSpace(order.GetString("requiredBy")))
		if occasionDate := order.GetDateTime("occasionDate"); !occasionDate.IsZero() {
			payload.Order.OccasionDate = StringDate(occasionDate.Time().Format("2006-01-02"))
		}
		payload.Order.BillingAddressLine1 = order.GetString("billingAddressLine1")
		payload.Order.BillingAddressLine2 = order.GetString("billingAddressLine2")
		payload.Order.BillingTown = order.GetString("billingTown")
		payload.Order.BillingCounty = order.GetString("billingCounty")
		payload.Order.BillingPostcode = order.GetString("billingPostcode")
		payload.Order.DeliverySameAsBilling = order.GetBool("deliverySameAsBilling")
		payload.Order.DeliveryAddressLine1 = order.GetString("deliveryAddressLine1")
		payload.Order.DeliveryAddressLine2 = order.GetString("deliveryAddressLine2")
		payload.Order.DeliveryTown = order.GetString("deliveryTown")
		payload.Order.DeliveryCounty = order.GetString("deliveryCounty")
		payload.Order.DeliveryPostcode = order.GetString("deliveryPostcode")

		context := emailContextPayload{
			EmailType:         "invoice",
			PaperweightItemId: order.GetString("paperweightOrderId"),
		}
		if frameIDs := order.GetStringSlice("frameOrderId"); len(frameIDs) == 1 {
			context.FrameItemId = frameIDs[0]
		}
		if request.EmailContext != nil {
			context.EventType = request.EmailContext.EventType
			context.EventNote = request.EmailContext.EventNote
			context.TemplateKey = request.EmailContext.TemplateKey
			context.Source = request.EmailContext.Source
		}
		payload.EmailContext = &context
		return nil
	})
	return payload, err
}

func loadSavedInvoiceItems(app core.App, order *core.Record) (invoicePayload, error) {
	frames, err := fetchOrderedFrameRecordsForOrder(app, order)
	if err != nil {
		return invoicePayload{}, fmt.Errorf("load invoice frames: %w", err)
	}
	if len(frames) != len(uniqueNonEmptyStrings(order.GetStringSlice("frameOrderId"))) {
		return invoicePayload{}, errors.New("one or more saved invoice frames could not be loaded")
	}
	paperweight, err := fetchPaperweightRecordForOrder(app, order)
	if err != nil {
		return invoicePayload{}, fmt.Errorf("load invoice paperweight: %w", err)
	}

	rawPayload := buildOrderProductPayload(frames, paperweight)
	extras := map[string]any{"notes": order.GetString("notes")}
	for _, key := range []string{"replacementFlowers", "collection", "delivery", "recreateButtonhole", "returnUnusedFlowers"} {
		enabled := order.GetBool(key)
		if order.Collection().Fields.GetByName(key) == nil {
			enabled = order.GetFloat(key+"Qty") > 0
		}
		extras[key] = enabled
		if enabled {
			extras[key+"Price"] = order.GetFloat(key + "Price")
		}
	}
	rawPayload["orderExtras"] = extras

	payload, err := decodeOrderDocumentPayload(rawPayload)
	if err != nil {
		return invoicePayload{}, fmt.Errorf("decode invoice items: %w", err)
	}
	for i := range payload.Frames {
		frame := &payload.Frames[i]
		if frame.Extras != nil && frame.Price.Val != nil && *frame.Price.Val != 0 {
			// Prefer the persisted price column after the frame-price migration.
			// Fall back to extras.framePrice for legacy frames with an unset price.
			frame.Extras.FramePrice = frame.Price
		}
	}
	return payload, nil
}

func savedOrderTotalPence(app core.App, order *core.Record) (int64, error) {
	payload, err := loadSavedInvoiceItems(app, order)
	if err != nil {
		return 0, err
	}
	return invoiceRowsTotalPence(buildInvoiceRows(payload)), nil
}

func poundsToPence(amount float64) int64 {
	pence := amount * 100
	if math.IsNaN(pence) || math.IsInf(pence, 0) {
		return 0
	}
	// Move by one float step to round fractional half-pennies such as 1.005.
	return int64(math.Round(math.Nextafter(pence, math.Copysign(math.Inf(1), pence))))
}

func invoiceRowsTotalPence(rows []invoiceRow) int64 {
	var total int64
	for _, row := range rows {
		total += row.amountPence
	}
	return total
}

func invoiceVATPence(grossPence int64) int64 {
	// VAT at 20% is one sixth of the gross price, rounded to the nearest penny.
	vat, remainder := grossPence/6, grossPence%6
	if remainder >= 3 {
		return vat + 1
	}
	if remainder <= -3 {
		return vat - 1
	}
	return vat
}

func formatPence(pence int64) string {
	if pence < 0 {
		return fmt.Sprintf("£-%d.%02d", -(pence / 100), -(pence % 100))
	}
	return fmt.Sprintf("£%d.%02d", pence/100, pence%100)
}
