package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

func newOrderStatusHistoryTestApp(t *testing.T) (core.App, *core.Record) {
	t.Helper()
	app, order := newPaymentTestOrder(t, 100)
	for _, migration := range core.AppMigrations.Items() {
		if migration.File == "20261201124500_create_order_status_logs.go" {
			if err := app.RunInTransaction(migration.Up); err != nil {
				t.Fatal(err)
			}
			registerOrderStatusHistory(app)
			return app, order
		}
	}
	t.Fatal("order status history migration not registered")
	return nil, nil
}

func readTestOrderStatusHistory(t *testing.T, app core.App, orderID string) []*core.Record {
	t.Helper()
	logs, err := app.FindRecordsByFilter(orderStatusLogsCollection, "orderId = {:orderId}", "changedAt,id", 0, 0, dbx.Params{"orderId": orderID})
	if err != nil {
		t.Fatal(err)
	}
	return logs
}

func TestOrderStatusHistoryForStaffUpdate(t *testing.T) {
	app, order := newOrderStatusHistoryTestApp(t)
	orders := order.Collection()
	orders.UpdateRule = types.Pointer("@request.auth.id != '' && @request.auth.collectionName = 'users'")
	if err := app.Save(orders); err != nil {
		t.Fatal(err)
	}
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	staff := core.NewRecord(users)
	staff.SetEmail("staff@example.test")
	staff.SetPassword("TestingFixturePassword123!")
	staff.Set("name", "Studio Member")
	if err := app.Save(staff); err != nil {
		t.Fatal(err)
	}
	token, err := staff.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	router, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	mux, err := router.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	request := func(method, path, auth, body string, want int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if auth != "" {
			req.Header.Set("Authorization", auth)
		}
		res := httptest.NewRecorder()
		mux.ServeHTTP(res, req)
		if res.Code != want {
			t.Fatalf("%s %s returned %d, want %d, body %s", method, path, res.Code, want, res.Body.String())
		}
		return res
	}
	logPath := "/api/collections/order_status_logs/records"
	if logs := readTestOrderStatusHistory(t, app, order.Id); len(logs) != 0 {
		t.Fatalf("existing order has fabricated history: %v", logs)
	}
	orderPath := "/api/collections/orders/records/" + order.Id
	res := request(http.MethodPatch, orderPath, token, `{"orderStatus":"chosen","orderStatusHistoryActor":"Untrusted value"}`, http.StatusOK)
	if strings.Contains(res.Body.String(), orderStatusHistoryActor) {
		t.Fatalf("staff actor metadata leaked into order response: %s", res.Body.String())
	}
	request(http.MethodPatch, orderPath, token, `{"orderStatus":"chosen","requiredBy":"Tomorrow"}`, http.StatusOK)
	logs := readTestOrderStatusHistory(t, app, order.Id)
	if len(logs) != 1 || logs[0].GetString("fromStatus") != "to_choose" || logs[0].GetString("toStatus") != "chosen" ||
		logs[0].GetString("actorName") != "Studio Member" || logs[0].GetDateTime("changedAt").IsZero() {
		t.Fatalf("unexpected status history: %v", logs)
	}
	res = request(http.MethodGet, logPath, "", "", http.StatusOK)
	var anonymous struct {
		Items []json.RawMessage
	}
	if err := json.Unmarshal(res.Body.Bytes(), &anonymous); err != nil || len(anonymous.Items) != 0 {
		t.Fatalf("unexpected anonymous status history: %s", res.Body.String())
	}
	request(http.MethodGet, logPath+"/"+logs[0].Id, token, "", http.StatusOK)
	request(http.MethodPost, logPath, token, `{}`, http.StatusForbidden)
	request(http.MethodPatch, logPath+"/"+logs[0].Id, token, `{"toStatus":"ready"}`, http.StatusForbidden)
	request(http.MethodDelete, logPath+"/"+logs[0].Id, token, "", http.StatusForbidden)

	app.OnRecordCreate(orderStatusLogsCollection).BindFunc(func(e *core.RecordEvent) error {
		return errors.New("history could not be stored")
	})
	request(http.MethodPatch, orderPath, token, `{"orderStatus":"in_progress"}`, http.StatusBadRequest)
	saved, err := app.FindRecordById("orders", order.Id)
	if err != nil {
		t.Fatal(err)
	}
	if saved.GetString("orderStatus") != "chosen" || len(readTestOrderStatusHistory(t, app, order.Id)) != 1 {
		t.Fatal("standalone status update was not rolled back with its history insert")
	}
}

func TestOrderStatusHistoryRollsBackWithPayment(t *testing.T) {
	app, order := newOrderStatusHistoryTestApp(t)
	if _, err := saveOrderPayment(app, order.Id, "", saveOrderPaymentInput{
		Amount: types.Pointer(30.0), PaymentType: "first_deposit",
	}); err != nil {
		t.Fatal(err)
	}
	forcedFailure := errors.New("history not saved")
	hookID := app.OnRecordCreate(orderStatusLogsCollection).BindFunc(func(e *core.RecordEvent) error {
		return forcedFailure
	})
	input := saveOrderPaymentInput{
		Amount: types.Pointer(70.0), PaymentType: "final_balance", RequiredBy: "15/12/2026", ArtistHours: 1,
		actorName: "Studio Member",
	}
	if _, err := saveOrderPayment(app, order.Id, "", input); !errors.Is(err, forcedFailure) {
		t.Fatalf("expected history failure, got %v", err)
	}
	app.OnRecordCreate(orderStatusLogsCollection).Unbind(hookID)
	saved, err := app.FindRecordById("orders", order.Id)
	if err != nil {
		t.Fatal(err)
	}
	if saved.GetString("orderStatus") != "to_choose" {
		t.Fatalf("unexpected stage after rollback: %s", saved.GetString("orderStatus"))
	}
	snapshot, err := readOrderPaymentSnapshot(app, order.Id)
	if err != nil || len(snapshot.Payments) != 1 {
		t.Fatalf("payment not rolled back: %+v (%v)", snapshot, err)
	}
	if _, err := saveOrderPayment(app, order.Id, "", input); err != nil {
		t.Fatal(err)
	}
	logs := readTestOrderStatusHistory(t, app, order.Id)
	if len(logs) != 1 || logs[0].GetString("fromStatus") != "to_choose" || logs[0].GetString("toStatus") != "chosen" ||
		logs[0].GetString("actorName") != "Studio Member" {
		t.Fatalf("unexpected payment status history: %v", logs)
	}
}
