package pb_migrations

import (
	"precious-petals/pb-crm/internal/orderpayments"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(reconcileOrderPaymentStatus, nil)
}

func reconcileOrderPaymentStatus(app core.App) error {
	var payments []struct {
		OrderID     string `db:"orderId"`
		PaymentType string `db:"paymentType"`
	}
	err := app.DB().Select("orderId", "paymentType").
		From("order_payments").
		Where(dbx.In("paymentType", "first_deposit", "second_deposit", "final_balance")).
		All(&payments)
	if err != nil {
		return err
	}

	paymentTypesByOrder := make(map[string][]string)
	for _, payment := range payments {
		paymentTypesByOrder[payment.OrderID] = append(paymentTypesByOrder[payment.OrderID], payment.PaymentType)
	}
	// Historical orders without a ledger milestone retain their saved status.
	for orderID, paymentTypes := range paymentTypesByOrder {
		status := orderpayments.Milestone(paymentTypes)
		_, err := app.DB().Update("orders", dbx.Params{"payment_status": status}, dbx.And(
			dbx.HashExp{"id": orderID},
			dbx.Not(dbx.HashExp{"payment_status": status}),
		)).Execute()
		if err != nil {
			return err
		}
	}
	return nil
}
