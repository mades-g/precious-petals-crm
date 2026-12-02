package orderpayments

// Milestone is the latest payment stage recorded in the ledger. The second
// and final stages can deliberately have zero amounts after other credits.
func Milestone(paymentTypes []string) string {
	status := ""
	for _, paymentType := range paymentTypes {
		switch paymentType {
		case "final_balance":
			return "final_balance_paid"
		case "second_deposit":
			status = "second_deposit_paid"
		case "first_deposit":
			if status == "" {
				status = "first_deposit_paid"
			}
		}
	}
	return status
}
