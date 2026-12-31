# Checkout payment integration boundary

A future payment operation needs an authorized order and checkout, a valid reservation, an immutable fully determined INR amount and a durable provider operation key. Persist provider references outside the inventory lock and handle verified capture, retries and late payment through reconciliation. No credentials, payment details, Razorpay orders or browser payment claims enter the local checkout path.
