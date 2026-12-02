package main

import (
	"database/sql"
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"precious-petals/pb-crm/internal/orderpayments"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

type orderPaymentSnapshot struct {
	Payments         []*core.Record `json:"payments"`
	PaymentStatus    string         `json:"paymentStatus"`
	PaidPence        int64          `json:"paidPence"`
	TotalPence       int64          `json:"totalPence"`
	OutstandingPence int64          `json:"outstandingPence"`
}

type saveOrderPaymentInput struct {
	Amount      *float64 `json:"amount"`
	PaymentType string   `json:"paymentType"`
	PaidAt      string   `json:"paidAt"`
	Notes       string   `json:"notes"`
	RequiredBy  string   `json:"requiredBy"`
	ArtistHours float64  `json:"artistHours"`
	actorName   string
}

func registerOrderPaymentRoutes(se *core.ServeEvent) {
	se.Router.GET("/api/orders/ready-payment-balances", func(e *core.RequestEvent) error {
		balances, err := readReadyOrderPaymentBalances(e.App)
		if err != nil {
			return e.InternalServerError("Failed to load ready order balances.", err)
		}
		return e.JSON(http.StatusOK, balances)
	}).Bind(apis.RequireAuth("users", "_superusers"))

	payments := se.Router.Group("/api/orders/{orderId}/payments").Bind(apis.RequireAuth("users", "_superusers"))
	payments.GET("", func(e *core.RequestEvent) error {
		snapshot, err := readOrderPaymentSnapshot(e.App, e.Request.PathValue("orderId"))
		if err != nil {
			return err
		}
		return e.JSON(http.StatusOK, snapshot)
	})
	save := func(e *core.RequestEvent) error {
		var input saveOrderPaymentInput
		if err := e.BindBody(&input); err != nil {
			return e.BadRequestError("Invalid payment details.", nil)
		}
		input.actorName = orderStatusActorName(e.Auth)
		payment, err := saveOrderPayment(e.App, e.Request.PathValue("orderId"), e.Request.PathValue("paymentId"), input)
		if err != nil {
			return err
		}
		return e.JSON(http.StatusOK, payment)
	}
	payments.POST("", save)
	payments.PATCH("/{paymentId}", save)
}

func findSavedOrderPayments(app core.App, orderID string) ([]*core.Record, error) {
	return app.FindRecordsByFilter("order_payments", "orderId = {:orderId}", "-paidAt,-id", 0, 0, dbx.Params{"orderId": orderID})
}

func findOrderForPayment(app core.App, orderID string) (*core.Record, error) {
	order, err := app.FindRecordById("orders", orderID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && order.GetBool("isDeleted")) {
		return nil, apis.NewNotFoundError("Order not found.", nil)
	}
	return order, err
}

func savedPaymentMilestone(payments []*core.Record) string {
	paymentTypes := make([]string, 0, len(payments))
	for _, payment := range payments {
		paymentTypes = append(paymentTypes, payment.GetString("paymentType"))
	}
	return orderpayments.Milestone(paymentTypes)
}

func savedOrderPaymentStatus(order *core.Record, payments []*core.Record) string {
	return firstNonEmpty(savedPaymentMilestone(payments), firstNonEmpty(order.GetString("payment_status"), "waiting_first_deposit"))
}

func savedPaymentsPaidPence(payments []*core.Record) int64 {
	var paidPence int64
	for _, payment := range payments {
		paidPence += poundsToPence(payment.GetFloat("amount"))
	}
	return paidPence
}

func readReadyOrderPaymentBalances(app core.App) (map[string]int64, error) {
	balances := make(map[string]int64)
	err := app.RunInTransaction(func(tx core.App) error {
		orders, err := tx.FindRecordsByFilter("orders", `orderStatus = "ready" && isDeleted = false`, "", 0, 0)
		if err != nil || len(orders) == 0 {
			return err
		}
		payments, err := tx.FindRecordsByFilter("order_payments", `orderId.orderStatus = "ready" && orderId.isDeleted = false`, "", 0, 0)
		if err != nil {
			return err
		}
		paymentsByOrder := make(map[string][]*core.Record)
		for _, payment := range payments {
			orderID := payment.GetString("orderId")
			paymentsByOrder[orderID] = append(paymentsByOrder[orderID], payment)
		}
		for _, order := range orders {
			payments := paymentsByOrder[order.Id]
			if savedOrderPaymentStatus(order, payments) != "final_balance_paid" {
				continue
			}
			totalPence, err := savedOrderTotalPence(tx, order)
			if err != nil {
				tx.Logger().Warn("Could not read ready order balance", "orderId", order.Id, "error", err)
				continue
			}
			balances[order.Id] = max(0, totalPence-savedPaymentsPaidPence(payments))
		}
		return nil
	})
	return balances, err
}

func readOrderPaymentSnapshot(app core.App, orderID string) (orderPaymentSnapshot, error) {
	snapshot := orderPaymentSnapshot{Payments: []*core.Record{}}
	err := app.RunInTransaction(func(tx core.App) error {
		order, err := findOrderForPayment(tx, orderID)
		if err != nil {
			return err
		}

		totalPence, err := savedOrderTotalPence(tx, order)
		if err != nil {
			return err
		}
		payments, err := findSavedOrderPayments(tx, orderID)
		if err != nil {
			return err
		}
		snapshot.Payments = append(snapshot.Payments, payments...)
		snapshot.PaymentStatus = savedOrderPaymentStatus(order, payments)
		snapshot.PaidPence = savedPaymentsPaidPence(payments)
		snapshot.TotalPence = totalPence
		snapshot.OutstandingPence = max(0, totalPence-snapshot.PaidPence)
		return nil
	})
	return snapshot, err
}

func saveOrderPayment(app core.App, orderID, paymentID string, input saveOrderPaymentInput) (*core.Record, error) {
	confirmation := input.PaymentType == "second_deposit" || input.PaymentType == "final_balance"
	switch input.PaymentType {
	case "first_deposit", "second_deposit", "final_balance", "other":
	default:
		return nil, apis.NewBadRequestError("Select a payment type.", nil)
	}
	if input.Amount == nil || math.IsNaN(*input.Amount) || math.IsInf(*input.Amount, 0) ||
		*input.Amount < 0 || *input.Amount >= 1e13 {
		return nil, apis.NewBadRequestError("Enter a valid amount.", nil)
	}
	amountPence := poundsToPence(*input.Amount)
	if math.Abs(*input.Amount*100-float64(amountPence)) > 1e-6 {
		return nil, apis.NewBadRequestError("Enter a payment amount to the nearest penny.", nil)
	}
	if amountPence == 0 && !confirmation {
		return nil, apis.NewBadRequestError("Amount must be greater than 0 for this payment type.", nil)
	}

	notes := strings.TrimSpace(input.Notes)
	if input.PaymentType == "other" && notes == "" {
		return nil, apis.NewBadRequestError("Notes are required for Other payments.", nil)
	}
	paidAt, err := types.ParseDateTime(strings.TrimSpace(input.PaidAt))
	if err != nil {
		return nil, apis.NewBadRequestError("Enter a valid payment date.", nil)
	}
	requiredBy := strings.TrimSpace(input.RequiredBy)
	if confirmation {
		if _, err := time.Parse("02/01/2006", requiredBy); err != nil {
			return nil, apis.NewBadRequestError("Enter a valid required by date.", nil)
		}
		if input.ArtistHours <= 0 || math.IsNaN(input.ArtistHours) || math.IsInf(input.ArtistHours, 0) {
			return nil, apis.NewBadRequestError("Artist hours must be greater than 0.", nil)
		}
	}

	var payment *core.Record
	err = app.RunInTransaction(func(tx core.App) error {
		order, err := findOrderForPayment(tx, orderID)
		if err != nil {
			return err
		}
		if order.GetString("orderStatus") == "cancelled" {
			return apis.NewBadRequestError("Payments cannot be changed on a cancelled order.", nil)
		}
		payments, err := findSavedOrderPayments(tx, orderID)
		if err != nil {
			return err
		}

		previousMilestone := savedPaymentMilestone(payments)
		var otherPaidPence int64
		var hasFirstDeposit, duplicateType bool
		for _, saved := range payments {
			if saved.Id == paymentID {
				payment = saved
				continue
			}
			savedType := saved.GetString("paymentType")
			hasFirstDeposit = hasFirstDeposit || savedType == "first_deposit"
			duplicateType = duplicateType || savedType == input.PaymentType
			otherPaidPence += poundsToPence(saved.GetFloat("amount"))
		}
		if paymentID != "" && payment == nil {
			return apis.NewNotFoundError("Payment not found for this order.", nil)
		}

		typeChanged := payment == nil || payment.GetString("paymentType") != input.PaymentType
		if typeChanged && input.PaymentType != "other" && duplicateType {
			return apis.NewBadRequestError("That payment type is already recorded.", nil)
		}
		if typeChanged && confirmation && !hasFirstDeposit {
			return apis.NewBadRequestError("Record first deposit before adding second deposit or final balance.", nil)
		}
		// Leave descriptive edits available on historical payments, even if
		// the order's pricing has changed since the payment was recorded.
		if typeChanged || poundsToPence(payment.GetFloat("amount")) != amountPence {
			totalPence, err := savedOrderTotalPence(tx, order)
			if err != nil {
				return err
			}
			remaining := max(0, totalPence-otherPaidPence)
			if amountPence > remaining {
				return apis.NewBadRequestError("Amount exceeds the saved outstanding balance.", nil)
			}
			if input.PaymentType == "final_balance" && amountPence != remaining {
				return apis.NewBadRequestError("Final balance must clear the saved remaining total.", nil)
			}
		}

		if payment == nil {
			collection, err := tx.FindCollectionByNameOrId("order_payments")
			if err != nil {
				return err
			}
			payment = core.NewRecord(collection)
			payment.Set("orderId", orderID)
			payments = append(payments, payment)
		}
		payment.Set("amount", float64(amountPence)/100)
		payment.Set("paymentType", input.PaymentType)
		payment.Set("paidAt", paidAt)
		payment.Set("notes", notes)
		if err := tx.Save(payment); err != nil {
			return err
		}

		status := savedPaymentMilestone(payments)
		if status == "" && previousMilestone != "" {
			status = "waiting_first_deposit"
		}
		orderChanged := status != "" && order.GetString("payment_status") != status
		if orderChanged {
			order.Set("payment_status", status)
		}
		if confirmation {
			artistHours := strconv.FormatFloat(input.ArtistHours, 'f', -1, 64)
			orderChanged = orderChanged || order.GetString("requiredBy") != requiredBy || order.GetString("artistHours") != artistHours
			order.Set("requiredBy", requiredBy)
			order.Set("artistHours", artistHours)
			if order.GetString("orderStatus") == "to_choose" {
				order.Set("orderStatus", "chosen")
				orderChanged = true
			}
		}
		if orderChanged {
			order.SetRaw(orderStatusHistoryActor, input.actorName)
			return tx.Save(order)
		}
		return nil
	})
	return payment, err
}
