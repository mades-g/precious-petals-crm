package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

func TestCRMCustomRoutePermissions(t *testing.T) {
	app := pocketbase.NewWithConfig(pocketbase.Config{DefaultDataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.ResetBootstrapState() })

	findCollection := func(name string) *core.Collection {
		t.Helper()
		collection, err := app.FindCollectionByNameOrId(name)
		if err != nil {
			t.Fatal(err)
		}
		return collection
	}
	users := findCollection("users")
	nonstaff := core.NewAuthCollection("nonstaff")
	for _, collection := range []*core.Collection{users, nonstaff} {
		collection.Fields.Add(&core.SelectField{Name: "role", Values: []string{"member", "admin"}, MaxSelect: 1})
		if err := app.Save(collection); err != nil {
			t.Fatal(err)
		}
	}

	accountToken := func(collection *core.Collection, email, role string) string {
		t.Helper()
		record := core.NewRecord(collection)
		record.SetEmail(email)
		record.SetPassword("RoutePermissionFixture123!")
		if role != "" {
			record.Set("role", role)
		}
		if err := app.Save(record); err != nil {
			t.Fatal(err)
		}
		token, err := record.NewAuthToken()
		if err != nil {
			t.Fatal(err)
		}
		return token
	}
	member := accountToken(users, "member@example.test", "member")
	admin := accountToken(users, "admin@example.test", "admin")
	outsideUser := accountToken(nonstaff, "outside@example.test", "admin")
	superuser := accountToken(findCollection(core.CollectionNameSuperusers), "superuser@example.test", "")

	router, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	event := &core.ServeEvent{App: app, Router: router}
	registerAdminRoutes(event, app)
	registerSmsRoutes(event, app)
	registerExportRoutes(event, app)
	mux, err := router.BuildMux()
	if err != nil {
		t.Fatal(err)
	}

	for _, endpoint := range []struct {
		method        string
		path          string
		memberStatus  int
		adminStatus   int
		superStatus   int
		adminResponse string
	}{
		{http.MethodGet, "/api/admin/users", http.StatusForbidden, http.StatusOK, http.StatusForbidden, "member@example.test"},
		{http.MethodPost, "/api/admin/users/password", http.StatusForbidden, http.StatusBadRequest, http.StatusForbidden, "Choose a member"},
		{http.MethodPost, "/api/sms/send", http.StatusBadRequest, http.StatusBadRequest, http.StatusBadRequest, "orderId is required"},
		{http.MethodGet, "/api/export/orders.xlsx?from=invalid", http.StatusBadRequest, http.StatusBadRequest, http.StatusBadRequest, "Invalid date format"},
	} {
		t.Run(endpoint.path, func(t *testing.T) {
			for _, scenario := range []struct {
				name     string
				token    string
				status   int
				contains string
			}{
				{"anonymous", "", http.StatusUnauthorized, ""},
				{"unrelated account", outsideUser, http.StatusForbidden, ""},
				{"member", member, endpoint.memberStatus, ""},
				{"admin", admin, endpoint.adminStatus, endpoint.adminResponse},
				{"superuser", superuser, endpoint.superStatus, ""},
			} {
				t.Run(scenario.name, func(t *testing.T) {
					request := httptest.NewRequest(endpoint.method, endpoint.path, strings.NewReader("{}"))
					request.Header.Set("Content-Type", "application/json")
					request.Header.Set("Authorization", scenario.token)
					response := httptest.NewRecorder()
					mux.ServeHTTP(response, request)
					if response.Code != scenario.status || !strings.Contains(response.Body.String(), scenario.contains) {
						t.Fatalf("got status %d, want %d with %q, body %s", response.Code, scenario.status, scenario.contains, response.Body.String())
					}
				})
			}
		})
	}
}
