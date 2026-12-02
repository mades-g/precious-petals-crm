package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

func newPaymentTestOrder(t *testing.T, total float64) (core.App, *core.Record) {
	t.Helper()
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.ResetBootstrapState() })

	paperweights := core.NewBaseCollection("order_paperweight_items")
	paperweights.Fields.Add(&core.NumberField{Name: "price"}, &core.NumberField{Name: "quantity"})
	orders := core.NewBaseCollection("orders")
	orders.Fields.Add(
		&core.TextField{Name: "payment_status"},
		&core.TextField{Name: "orderStatus"},
		&core.TextField{Name: "requiredBy"},
		&core.TextField{Name: "artistHours"},
		&core.BoolField{Name: "isDeleted"},
		&core.RelationField{Name: "paperweightOrderId", CollectionId: paperweights.Id, MaxSelect: 1},
	)
	payments := core.NewBaseCollection("order_payments")
	payments.Fields.Add(
		&core.RelationField{Name: "orderId", CollectionId: orders.Id, MaxSelect: 1},
		&core.NumberField{Name: "amount"},
		&core.TextField{Name: "paymentType"},
		&core.DateField{Name: "paidAt"},
		&core.TextField{Name: "notes"},
	)
	for _, collection := range []*core.Collection{paperweights, orders, payments} {
		if err := app.Save(collection); err != nil {
			t.Fatal(err)
		}
	}

	paperweight := core.NewRecord(paperweights)
	paperweight.Set("price", total)
	paperweight.Set("quantity", 1)
	if err := app.Save(paperweight); err != nil {
		t.Fatal(err)
	}
	order := core.NewRecord(orders)
	order.Set("paperweightOrderId", paperweight.Id)
	order.Set("payment_status", "waiting_first_deposit")
	order.Set("orderStatus", "to_choose")
	if err := app.Save(order); err != nil {
		t.Fatal(err)
	}
	return app, order
}

func TestPaymentStatusUsesSavedMilestones(t *testing.T) {
	app, order := newPaymentTestOrder(t, 120.30)
	first, err := saveOrderPayment(app, order.Id, "", saveOrderPaymentInput{
		Amount: types.Pointer(20.10), PaymentType: "first_deposit", PaidAt: "2026-12-01",
	})
	if err != nil {
		t.Fatal(err)
	}
	finalInput := saveOrderPaymentInput{
		Amount: types.Pointer(100.20), PaymentType: "final_balance",
		RequiredBy: "15/12/2026", ArtistHours: 1.5,
	}
	partial := finalInput
	partial.Amount = types.Pointer(100.19)
	if _, err = saveOrderPayment(app, order.Id, "", partial); err == nil {
		t.Fatal("accepted a final balance leaving one penny unpaid")
	}
	final, err := saveOrderPayment(app, order.Id, "", finalInput)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = saveOrderPayment(app, order.Id, first.Id, saveOrderPaymentInput{
		Amount: types.Pointer(20.10), PaymentType: "first_deposit", PaidAt: first.GetString("paidAt"),
		Notes: "Corrected note",
	}); err != nil {
		t.Fatal(err)
	}

	snapshot, err := readOrderPaymentSnapshot(app, order.Id)
	if err != nil {
		t.Fatal(err)
	}
	if snapshot.PaymentStatus != "final_balance_paid" || snapshot.OutstandingPence != 0 ||
		snapshot.PaidPence != 12030 || len(snapshot.Payments) != 2 {
		t.Fatalf("unexpected paid snapshot: %+v", snapshot)
	}
	persisted, err := app.FindRecordById("orders", order.Id)
	if err != nil {
		t.Fatal(err)
	}
	if persisted.GetString("payment_status") != "final_balance_paid" ||
		persisted.GetString("orderStatus") != "chosen" || persisted.GetString("requiredBy") != "15/12/2026" ||
		persisted.GetString("artistHours") != "1.5" {
		t.Fatalf("unexpected saved confirmation: %v", persisted.FieldsData())
	}

	if _, err = saveOrderPayment(app, order.Id, final.Id, saveOrderPaymentInput{
		Amount: finalInput.Amount, PaymentType: "other", Notes: "Corrected payment category",
	}); err != nil {
		t.Fatal(err)
	}
	persisted, err = app.FindRecordById("orders", order.Id)
	if err != nil || persisted.GetString("payment_status") != "first_deposit_paid" {
		t.Fatalf("expected the saved status to fall back to the first deposit: %v", err)
	}
}

func TestPaymentTransactionRollsBackWhenOrderSaveFails(t *testing.T) {
	app, order := newPaymentTestOrder(t, 100)
	if _, err := saveOrderPayment(app, order.Id, "", saveOrderPaymentInput{
		Amount: types.Pointer(100.0), PaymentType: "first_deposit",
	}); err != nil {
		t.Fatal(err)
	}
	saveFailure := errors.New("order cannot be saved")
	hookID := app.OnRecordUpdate("orders").BindFunc(func(e *core.RecordEvent) error {
		return saveFailure
	})

	input := saveOrderPaymentInput{
		Amount: types.Pointer(0.0), PaymentType: "final_balance", RequiredBy: "15/12/2026", ArtistHours: 1,
	}
	if _, err := saveOrderPayment(app, order.Id, "", input); !errors.Is(err, saveFailure) {
		t.Fatalf("expected order save failure, got %v", err)
	}
	app.OnRecordUpdate("orders").Unbind(hookID)
	snapshot, err := readOrderPaymentSnapshot(app, order.Id)
	if err != nil || len(snapshot.Payments) != 1 || snapshot.PaymentStatus != "first_deposit_paid" {
		t.Fatalf("payment was not rolled back: %+v (%v)", snapshot, err)
	}
	if _, err := saveOrderPayment(app, order.Id, "", input); err != nil {
		t.Fatalf("zero final balance confirmation should succeed: %v", err)
	}
	snapshot, err = readOrderPaymentSnapshot(app, order.Id)
	if err != nil || snapshot.OutstandingPence != 0 || snapshot.PaymentStatus != "final_balance_paid" {
		t.Fatalf("unexpected zero final payment snapshot: %+v (%v)", snapshot, err)
	}
}

func TestReadyPaymentBalancesUseCurrentSavedTotals(t *testing.T) {
	app, order := newPaymentTestOrder(t, 120.30)
	if _, err := saveOrderPayment(app, order.Id, "", saveOrderPaymentInput{
		Amount: types.Pointer(20.10), PaymentType: "first_deposit",
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := saveOrderPayment(app, order.Id, "", saveOrderPaymentInput{
		Amount: types.Pointer(100.20), PaymentType: "final_balance",
		RequiredBy: "15/12/2026", ArtistHours: 1,
	}); err != nil {
		t.Fatal(err)
	}
	order, err := app.FindRecordById("orders", order.Id)
	if err != nil {
		t.Fatal(err)
	}
	order.Set("orderStatus", "ready")
	if err := app.Save(order); err != nil {
		t.Fatal(err)
	}

	legacy := core.NewRecord(order.Collection())
	legacy.Set("orderStatus", "ready")
	legacy.Set("payment_status", "final_balance_paid")
	if err := app.Save(legacy); err != nil {
		t.Fatal(err)
	}
	depositOnly := core.NewRecord(order.Collection())
	depositOnly.Set("orderStatus", "ready")
	depositOnly.Set("payment_status", "first_deposit_paid")
	if err := app.Save(depositOnly); err != nil {
		t.Fatal(err)
	}

	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	otherAccounts := core.NewAuthCollection("other_accounts")
	if err := app.Save(otherAccounts); err != nil {
		t.Fatal(err)
	}
	tokenFor := func(collection *core.Collection) string {
		t.Helper()
		user := core.NewRecord(collection)
		user.SetEmail("ready-balances@example.test")
		user.SetPassword("ReadyBalanceFixture123!")
		if err := app.Save(user); err != nil {
			t.Fatal(err)
		}
		token, err := user.NewAuthToken()
		if err != nil {
			t.Fatal(err)
		}
		return token
	}
	staffToken, outsideToken := tokenFor(users), tokenFor(otherAccounts)

	router, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	registerOrderPaymentRoutes(&core.ServeEvent{App: app, Router: router})
	mux, err := router.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	requestBalances := func(token string, wantStatus int) map[string]int64 {
		t.Helper()
		request := httptest.NewRequest(http.MethodGet, "/api/orders/ready-payment-balances", nil)
		request.Header.Set("Authorization", token)
		response := httptest.NewRecorder()
		mux.ServeHTTP(response, request)
		if response.Code != wantStatus {
			t.Fatalf("balances returned %d, want %d: %s", response.Code, wantStatus, response.Body)
		}
		if wantStatus != http.StatusOK {
			return nil
		}
		var balances map[string]int64
		if err := json.NewDecoder(response.Body).Decode(&balances); err != nil {
			t.Fatal(err)
		}
		return balances
	}
	requestBalances("", http.StatusUnauthorized)
	requestBalances(outsideToken, http.StatusForbidden)
	balances := requestBalances(staffToken, http.StatusOK)
	for _, id := range []string{order.Id, legacy.Id} {
		if amount, exists := balances[id]; !exists || amount != 0 {
			t.Fatalf("expected a cleared balance for eligible order: %v", balances)
		}
	}
	if len(balances) != 2 {
		t.Fatalf("expected only orders with a final payment status: %v", balances)
	}

	paperweight, err := app.FindRecordById("order_paperweight_items", order.GetString("paperweightOrderId"))
	if err != nil {
		t.Fatal(err)
	}
	paperweight.Set("price", 145.31)
	if err := app.Save(paperweight); err != nil {
		t.Fatal(err)
	}
	balances = requestBalances(staffToken, http.StatusOK)
	snapshot, err := readOrderPaymentSnapshot(app, order.Id)
	if err != nil || snapshot.OutstandingPence != 2501 || balances[order.Id] != snapshot.OutstandingPence {
		t.Fatalf("batch and detail must reflect the outstanding balance after a price edit: %v, %+v (%v)", balances, snapshot, err)
	}

	order.Set("isDeleted", true)
	if err := app.Save(order); err != nil {
		t.Fatal(err)
	}
	legacy.Set("orderStatus", "in_progress")
	if err := app.Save(legacy); err != nil {
		t.Fatal(err)
	}
	if balances := requestBalances(staffToken, http.StatusOK); balances == nil || len(balances) != 0 {
		t.Fatalf("expected an empty response for deleted, non-ready, and non-final orders: %v", balances)
	}
}
