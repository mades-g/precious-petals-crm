package pb_migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

const orderStatusLogsCollection = "order_status_logs"

func init() {
	m.Register(func(app core.App) error {
		orders, err := app.FindCollectionByNameOrId("orders")
		if err != nil {
			return err
		}

		logs := core.NewBaseCollection(orderStatusLogsCollection)
		logs.ListRule = types.Pointer(crmStaffRule)
		logs.ViewRule = types.Pointer(crmStaffRule)
		logs.Fields.Add(
			&core.RelationField{Name: "orderId", CollectionId: orders.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
			&core.TextField{Name: "fromStatus"},
			&core.TextField{Name: "toStatus", Required: true},
			&core.DateField{Name: "changedAt", Required: true},
			&core.TextField{Name: "actorName"},
		)
		logs.AddIndex("idx_order_status_logs_order_changed", false, "orderId, changedAt", "")
		return app.Save(logs)
	}, func(app core.App) error {
		logs, err := app.FindCollectionByNameOrId(orderStatusLogsCollection)
		if err != nil {
			return err
		}
		return app.Delete(logs)
	})
}
