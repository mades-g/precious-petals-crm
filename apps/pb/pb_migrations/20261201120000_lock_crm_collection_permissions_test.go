package pb_migrations

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

func TestCRMCollectionPermissions(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.ResetBootstrapState() })

	save := func(model core.Model) {
		t.Helper()
		if err := app.Save(model); err != nil {
			t.Fatal(err)
		}
	}
	findCollection := func(name string) *core.Collection {
		t.Helper()
		collection, err := app.FindCollectionByNameOrId(name)
		if err != nil {
			t.Fatal(err)
		}
		return collection
	}

	users := findCollection("users")
	users.Fields.Add(&core.SelectField{Name: "role", Values: []string{"member", "admin"}, MaxSelect: 1})
	save(users)

	contacts := core.NewAuthCollection("nonstaff")
	save(contacts)

	newAccount := func(collection *core.Collection, email, role string) (string, string) {
		t.Helper()
		record := core.NewRecord(collection)
		record.SetEmail(email)
		record.SetPassword("TestingFixturePassword123!")
		if role != "" {
			record.Set("role", role)
		}
		save(record)
		token, err := record.NewAuthToken()
		if err != nil {
			t.Fatal(err)
		}
		return record.Id, token
	}

	memberID, member := newAccount(users, "member@example.test", "member")
	adminID, admin := newAccount(users, "admin@example.test", "admin")
	_, legacy := newAccount(users, "legacy@example.test", "")
	_, nonstaff := newAccount(contacts, "nonstaff@example.test", "")
	superusers := findCollection(core.CollectionNameSuperusers)
	_, superuser := newAccount(superusers, "superuser@example.test", "")

	recordPaths := map[string]string{}
	for _, name := range []string{
		"customers", "orders", "order_frame_items", "order_paperweight_items",
		"order_payments", "email_logs", "sms_logs",
	} {
		collection := core.NewBaseCollection(name)
		collection.Fields.Add(&core.TextField{Name: "name"})
		if name == "orders" {
			collection.Fields.Add(
				&core.SelectField{Name: "payment_status", Values: []string{"waiting_first_deposit", "first_deposit_paid"}, MaxSelect: 1},
				&core.SelectField{Name: "orderStatus", Values: []string{"draft", "cancelled"}, MaxSelect: 1},
				&core.BoolField{Name: "isDeleted"},
			)
		}
		collection.ListRule = types.Pointer("")
		collection.ViewRule = types.Pointer("")
		save(collection)
		record := core.NewRecord(collection)
		record.Set("name", name+" fixture")
		if name == "orders" {
			record.Set("payment_status", "first_deposit_paid")
			record.Set("orderStatus", "cancelled")
		}
		save(record)
		recordPaths[name] = "/api/collections/" + name + "/records/" + record.Id
	}

	if err := app.RunInTransaction(lockCRMCollectionPermissions); err != nil {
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

	request := func(t *testing.T, method, path, token, body string, status int, contains string) {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", token)
		}
		res := httptest.NewRecorder()
		mux.ServeHTTP(res, req)
		if res.Code != status || !strings.Contains(res.Body.String(), contains) {
			t.Fatalf("%s %s returned %d, want %d with %q, body %s", method, path, res.Code, status, contains, res.Body.String())
		}
	}

	for name, path := range recordPaths {
		t.Run(name, func(t *testing.T) {
			list := "/api/collections/" + name + "/records"
			request(t, http.MethodGet, list, "", "", http.StatusOK, `"items":[]`)
			request(t, http.MethodGet, path, "", "", http.StatusNotFound, "")
			request(t, http.MethodGet, path, nonstaff, "", http.StatusNotFound, "")
			request(t, http.MethodGet, path, member, "", http.StatusOK, name+" fixture")
			request(t, http.MethodGet, path, admin, "", http.StatusOK, name+" fixture")
		})
	}

	orders := "/api/collections/orders/records"
	usersPath := "/api/collections/users/records"
	payments := "/api/collections/order_payments/records"
	t.Run("staff accounts and account administration", func(t *testing.T) {
		request(t, http.MethodPost, usersPath, "", `{}`, http.StatusForbidden, "")
		request(t, http.MethodPost, usersPath, admin, `{}`, http.StatusForbidden, "")
		request(t, http.MethodGet, usersPath+"/"+memberID, member, "", http.StatusOK, `"role":"member"`)
		request(t, http.MethodGet, usersPath+"/"+adminID, member, "", http.StatusNotFound, "")
		request(t, http.MethodPatch, usersPath+"/"+memberID, member, `{"name":"Studio Member"}`, http.StatusOK, "Studio Member")
		request(t, http.MethodPatch, usersPath+"/"+memberID, member, `{"role":"admin"}`, http.StatusNotFound, "")
		request(t, http.MethodPatch, usersPath+"/"+memberID, admin, `{"role":"admin"}`, http.StatusNotFound, "")
		request(t, http.MethodDelete, usersPath+"/"+memberID, member, "", http.StatusForbidden, "")
		request(t, http.MethodGet, usersPath+"/"+adminID, superuser, "", http.StatusOK, `"role":"admin"`)
	})

	t.Run("orders and payment writes", func(t *testing.T) {
		request(t, http.MethodGet, recordPaths["orders"], legacy, "", http.StatusOK, "orders fixture")
		request(t, http.MethodPost, orders, "", `{"payment_status":"waiting_first_deposit"}`, http.StatusBadRequest, "")
		request(t, http.MethodPost, orders, member, `{"payment_status":"waiting_first_deposit"}`, http.StatusOK, `"payment_status":"waiting_first_deposit"`)
		request(t, http.MethodPost, orders, member, `{"payment_status":"first_deposit_paid"}`, http.StatusBadRequest, "")
		request(t, http.MethodPatch, recordPaths["orders"], member, `{"name":"Revised order"}`, http.StatusOK, "Revised order")
		request(t, http.MethodPatch, recordPaths["orders"], member, `{"payment_status":"waiting_first_deposit"}`, http.StatusNotFound, "")
		request(t, http.MethodPatch, recordPaths["orders"], admin, `{"payment_status":"waiting_first_deposit"}`, http.StatusNotFound, "")
		request(t, http.MethodPatch, recordPaths["orders"], member, `{"isDeleted":true}`, http.StatusNotFound, "")
		request(t, http.MethodPatch, recordPaths["orders"], admin, `{"isDeleted":true}`, http.StatusOK, `"isDeleted":true`)
		request(t, http.MethodDelete, recordPaths["orders"], admin, "", http.StatusForbidden, "")
		request(t, http.MethodPost, payments, member, `{}`, http.StatusForbidden, "")
		request(t, http.MethodPatch, recordPaths["order_payments"], admin, `{"name":"Altered"}`, http.StatusForbidden, "")
		request(t, http.MethodDelete, recordPaths["order_payments"], admin, "", http.StatusForbidden, "")
	})

	t.Run("staff work and communication audit history", func(t *testing.T) {
		request(t, http.MethodPatch, recordPaths["customers"], member, `{"name":"Updated customer"}`, http.StatusOK, "Updated customer")
		request(t, http.MethodDelete, recordPaths["order_frame_items"], member, "", http.StatusNoContent, "")
		request(t, http.MethodDelete, recordPaths["order_paperweight_items"], member, "", http.StatusNoContent, "")
		request(t, http.MethodPatch, recordPaths["email_logs"], member, `{"name":"Changed"}`, http.StatusForbidden, "")
		request(t, http.MethodDelete, recordPaths["sms_logs"], admin, "", http.StatusForbidden, "")
	})
}
