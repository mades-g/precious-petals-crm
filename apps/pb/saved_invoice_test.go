package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/router"
)

func TestInvoiceUsesSavedRowsAndPayments(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.ResetBootstrapState() })

	saveCollection := func(name string, fields ...core.Field) *core.Collection {
		t.Helper()
		collection := core.NewBaseCollection(name)
		collection.Fields.Add(fields...)
		if err := app.Save(collection); err != nil {
			t.Fatal(err)
		}
		return collection
	}
	saveRecord := func(collection *core.Collection, values map[string]any) *core.Record {
		t.Helper()
		record := core.NewRecord(collection)
		for key, value := range values {
			record.Set(key, value)
		}
		if err := app.Save(record); err != nil {
			t.Fatal(err)
		}
		return record
	}
	frames := saveCollection("order_frame_items", &core.NumberField{Name: "price"}, &core.JSONField{Name: "extras"},
		&core.TextField{Name: "frameType"}, &core.TextField{Name: "glassType"}, &core.TextField{Name: "glassEngraving"})
	paperweights := saveCollection("order_paperweight_items", &core.NumberField{Name: "price"}, &core.NumberField{Name: "quantity"})
	orders := saveCollection("orders", &core.NumberField{Name: "orderNo"}, &core.BoolField{Name: "isDeleted"},
		&core.DateField{Name: "occasionDate"}, &core.TextField{Name: "billingAddressLine1"},
		&core.TextField{Name: "deliveryAddressLine1"}, &core.TextField{Name: "notes"},
		&core.BoolField{Name: "collection"}, &core.NumberField{Name: "collectionPrice"},
		&core.BoolField{Name: "delivery"}, &core.NumberField{Name: "deliveryPrice"},
		&core.RelationField{Name: "frameOrderId", CollectionId: frames.Id, MaxSelect: 5},
		&core.RelationField{Name: "paperweightOrderId", CollectionId: paperweights.Id, MaxSelect: 1})
	customers := saveCollection("customers", &core.TextField{Name: "firstName"}, &core.TextField{Name: "surname"},
		&core.EmailField{Name: "email"}, &core.RelationField{Name: "orderId", CollectionId: orders.Id, MaxSelect: 1})
	ledger := saveCollection("order_payments", &core.RelationField{Name: "orderId", CollectionId: orders.Id, MaxSelect: 1},
		&core.NumberField{Name: "amount"}, &core.DateField{Name: "paidAt"})

	frame := saveRecord(frames, map[string]any{
		"price": 120.10, "frameType": "Oak", "glassType": "Clearview uv glass", "glassEngraving": "Keepsake",
		"extras": map[string]any{"framePrice": 999.99, "mountPrice": "5.20", "glassPrice": 8.30, "glassEngravingPrice": 7.40},
	})
	legacyFrame := saveRecord(frames, map[string]any{
		"frameType": "Beech", "glassType": "Conservation glass", "extras": map[string]any{"framePrice": 12.50, "glassPrice": 10},
	})
	paperweight := saveRecord(paperweights, map[string]any{"price": 20.50, "quantity": 3})
	order := saveRecord(orders, map[string]any{
		"orderNo": 1021, "occasionDate": "2026-08-23", "billingAddressLine1": "1 Billing Road", "deliveryAddressLine1": "2 Delivery Road",
		"notes": "Saved invoice note", "collection": true, "collectionPrice": 6, "deliveryPrice": 40,
		"frameOrderId": []string{frame.Id, legacyFrame.Id}, "paperweightOrderId": paperweight.Id,
	})
	customer := saveRecord(customers, map[string]any{
		"firstName": "Taylor", "surname": "Example", "email": "saved@example.test", "orderId": order.Id,
	})
	otherOrder := saveRecord(orders, map[string]any{"orderNo": 1022})
	saveRecord(ledger, map[string]any{"amount": 0.10, "paidAt": "2026-08-31", "orderId": order.Id})
	saveRecord(ledger, map[string]any{"amount": 0.20, "paidAt": "2026-09-01", "orderId": order.Id})
	saveRecord(ledger, map[string]any{"amount": 100, "paidAt": "2026-09-01", "orderId": otherOrder.Id})

	body := fmt.Sprintf(`{
		"order":{"orderId":%q,"orderNo":999,"billingAddressLine1":"Draft billing address"},
		"customer":{"email":"draft@example.test"},
		"frames":[{"price":999}],
		"orderExtras":{"replacementFlowers":true,"replacementFlowersPrice":40,"notes":"Draft invoice note"},
		"totals":{"grandTotal":999,"paidTotal":999,"balanceDue":0},
		"emailContext":{"emailType":"generic","orderId":%q,"customerId":"draft-customers","eventNote":"Manual send"}
	}`, order.Id, otherOrder.Id)
	request := httptest.NewRequest(http.MethodPost, "/api/invoice/preview", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	payload, err := invoiceFromRequest(&core.RequestEvent{App: app, Event: router.Event{Request: request}})
	if err != nil {
		t.Fatal(err)
	}
	if payload.Customer.Email != "saved@example.test" {
		t.Fatalf("invoice email recipient = %q", payload.Customer.Email)
	}
	logContext, _ := buildEmailLogContextFromPayload(payload, "invoice", "manual", "invoice")
	if logContext.OrderId != order.Id || logContext.CustomerId != customer.Id ||
		logContext.PaperweightItemId != paperweight.Id || logContext.EmailType != "invoice" || logContext.EventNote != "Manual send" {
		t.Fatalf("invoice email log context = %+v", logContext)
	}

	view := buildInvoiceViewModel(payload, "", "", true)
	if view.InvoiceNo != "1021" || view.OccasionDate != "23/08/2026" || view.Notes != "Saved invoice note" ||
		!strings.Contains(view.Address, "1 Billing Road") || !strings.Contains(view.DeliveryAddress, "2 Delivery Road") {
		t.Fatalf("invoice did not use saved order details: %+v", view)
	}
	if view.GrandTotal != "£180.00" || view.SubTotal != "£150.00" || view.VatTotal != "£30.00" ||
		view.Credits != "£0.30" || view.BalanceDue != "£179.70" {
		t.Fatalf("unexpected invoice totals: %+v", view)
	}
	if len(view.Rows) != 7 || view.Rows[0].Amount != "£120.10" || view.Rows[4].Amount != "£12.50" ||
		view.Rows[5].Amount != "£20.50" || view.Rows[5].Description != "Paperweight - Quantity 3" {
		t.Fatalf("unexpected invoice lines: %+v", view.Rows)
	}
	if total, err := savedOrderTotalPence(app, order); err != nil || total != 18000 {
		t.Fatalf("saved order total for payment = %d, %v", total, err)
	}
}

func TestInvoiceRoundsPenceAndVAT(t *testing.T) {
	if pence := poundsToPence(1.005); pence != 101 {
		t.Errorf("1.005 pounds rounded to %d pence, want 101", pence)
	}
	if vat := invoiceVATPence(16750); vat != 2792 {
		t.Errorf("VAT rounded to %d pence, want 2792", vat)
	}
}
