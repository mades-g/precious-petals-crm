package main

import (
	"fmt"
	"strings"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

const orderStatusLogsCollection = "order_status_logs"

// This key is not a schema field, so the record API cannot accept it as input.
const orderStatusHistoryActor = "orderStatusHistoryActor"

func orderStatusActorName(auth *core.Record) string {
	if auth == nil {
		return ""
	}
	return strings.TrimSpace(auth.GetString("name"))
}

func registerOrderStatusHistory(app core.App) {
	app.OnRecordUpdateRequest("orders").BindFunc(func(e *core.RecordRequestEvent) error {
		e.Record.SetRaw(orderStatusHistoryActor, orderStatusActorName(e.Auth))
		e.Record.Hide(orderStatusHistoryActor)
		return e.Next()
	})
	app.OnRecordUpdateExecute("orders").BindFunc(func(e *core.RecordEvent) error {
		app := e.App
		return app.RunInTransaction(func(tx core.App) error {
			before, err := tx.FindRecordById("orders", e.Record.Id)
			if err != nil {
				return fmt.Errorf("read order before update: %w", err)
			}
			from := before.GetString("orderStatus")

			// Execute the update and its audit insert through the same database
			// connection, reusing the payment transaction when already inside one.
			e.App = tx
			defer func() { e.App = app }()
			if err := e.Next(); err != nil {
				return err
			}
			if from == e.Record.GetString("orderStatus") {
				return nil
			}

			// A record can have unchanged-field filtering enabled. Read the
			// actual result so a stale model cannot generate a false transition.
			after, err := tx.FindRecordById("orders", e.Record.Id)
			if err != nil {
				return fmt.Errorf("read order after update: %w", err)
			}
			to := after.GetString("orderStatus")
			if from == to {
				return nil
			}
			if to == "" {
				to = "no_status"
			}

			collection, err := tx.FindCollectionByNameOrId(orderStatusLogsCollection)
			if err != nil {
				return fmt.Errorf("find order status history: %w", err)
			}
			entry := core.NewRecord(collection)
			entry.Set("orderId", after.Id)
			entry.Set("fromStatus", from)
			entry.Set("toStatus", to)
			entry.Set("changedAt", types.NowDateTime())
			entry.Set("actorName", e.Record.GetString(orderStatusHistoryActor))
			if err := tx.SaveWithContext(e.Context, entry); err != nil {
				return fmt.Errorf("save order status history: %w", err)
			}
			return nil
		})
	})
}
