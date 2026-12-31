# Customer order implementation

The reserved checkout offers an explicit local simulated order action. The browser keeps an uncertain create operation in memory for exact replay and can recover the latest scoped order on the status page. The status view shows the order reference, purchased lines, merchandise subtotal and simulated delivery. Its cancellation action refreshes from the server and never creates payment or shipping records. The countdown remains a checkout feature.
