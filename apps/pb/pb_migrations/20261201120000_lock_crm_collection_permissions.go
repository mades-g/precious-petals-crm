package pb_migrations

import (
	"fmt"

	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

const crmStaffRule = "@request.auth.id != '' && @request.auth.collectionName = 'users'"

func init() {
	// A rollback keeps the restricted rules in place.
	m.Register(lockCRMCollectionPermissions, nil)
}

func lockCRMCollectionPermissions(app core.App) error {
	staff := types.Pointer(crmStaffRule)
	for _, name := range []string{
		"customers", "orders", "order_frame_items", "order_paperweight_items",
		"order_payments", "email_logs", "sms_logs",
	} {
		collection, err := app.FindCollectionByNameOrId(name)
		if err != nil {
			return fmt.Errorf("load %s permissions: %w", name, err)
		}
		collection.ListRule = staff
		collection.ViewRule = staff
		collection.CreateRule = nil
		collection.UpdateRule = nil
		collection.DeleteRule = nil

		switch name {
		case "customers":
			collection.CreateRule = staff
			collection.UpdateRule = staff
		case "orders":
			collection.CreateRule = types.Pointer(crmStaffRule +
				" && @request.body.payment_status = 'waiting_first_deposit'" +
				" && (@request.body.isDeleted:isset = false || @request.body.isDeleted = false)")
			collection.UpdateRule = types.Pointer(crmStaffRule +
				" && @request.body.payment_status:changed = false" +
				" && (@request.body.isDeleted:changed = false || (@request.auth.role = 'admin' && orderStatus = 'cancelled'))")
		case "order_frame_items", "order_paperweight_items":
			collection.CreateRule = staff
			collection.UpdateRule = staff
			collection.DeleteRule = staff
		}
		if err := app.Save(collection); err != nil {
			return fmt.Errorf("save %s permissions: %w", name, err)
		}
	}

	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return fmt.Errorf("load staff account permissions: %w", err)
	}
	owner := crmStaffRule + " && id = @request.auth.id"
	users.ListRule = types.Pointer(owner)
	users.ViewRule = types.Pointer(owner)
	users.CreateRule = nil
	users.UpdateRule = types.Pointer(owner + " && @request.body.role:changed = false")
	users.DeleteRule = nil
	users.ManageRule = nil
	return app.Save(users)
}
