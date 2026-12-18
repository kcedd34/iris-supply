/// The receipt simulation and the supplier delay test, through the REST API.
Class RushDesk.Test.TestWhatIf Extends RushDesk.Test.Base
{

Method TestAFreshReceiptLetsMoreOrdersShip()
{
    set body=..Get("/v1/simulate/receipt?item=PART001&qty=500&arrives=2026-12-14&expires=2027-03-01",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.before.coveredOrders,271,"orders that ship on the stock on hand")
    do $$$AssertEquals(body.after.coveredOrders,311,"orders that ship with the receipt")
    do $$$AssertEquals(body.gain.orders,119,"orders gained")
    do $$$AssertTrue(body.verdict.usable,"the receipt is usable")
    do $$$AssertEquals(body.verdict.usableUntil,"2027-02-08","ships until 21 days before it expires")
    do $$$AssertTrue($extract(body.receiptId,1,4)="RCT-","the receipt has a fingerprint")
}

Method TestTheBoundaryShipsOnArrivalDayOnly()
{
    set body=..Get("/v1/simulate/receipt?item=PART001&qty=500&arrives=2026-12-14&expires=2027-01-04",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertTrue(body.verdict.boundary,"exactly 21 days left is the boundary")
    do $$$AssertTrue(body.gain.lines>0,"it still covers some lines")
}

Method TestOneDayShortCannotShip()
{
    set body=..Get("/v1/simulate/receipt?item=PART001&qty=500&arrives=2026-12-14&expires=2027-01-03",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertTrue('body.verdict.usable,"20 days left is not enough")
    do $$$AssertEquals(body.gain.lines,0,"no gain")
}

Method TestBadReceiptsAreRefused()
{
    set body=..Get("/v1/simulate/receipt?item=NOPE",.status)
    do $$$AssertEquals(status,404,"unknown part is 404")
    do $$$AssertEquals(body.error,"item_not_found","error code")
    set body=..Get("/v1/simulate/receipt",.status)
    do $$$AssertEquals(status,400,"missing part is 400")
    set body=..Get("/v1/simulate/receipt?item=PART001&arrives=tomorrow",.status)
    do $$$AssertEquals(status,400,"bad date is 400")
}

Method TestDelayCurveStartsCleanAndBreaksWithinADay()
{
    set body=..Get("/v1/simulate/delay",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.curve.%Size(),8,"eight delays tested")
    do $$$AssertEquals(body.curve.%Get(0).lostLines,0,"nothing is lost on time")
    do $$$AssertEquals(body.firstBreakDays,1,"one day late already breaks orders")
    do $$$AssertEquals(body.baseline.coveredOrders,350,"every order ships on time at the baseline")
    do $$$AssertEquals(body.overview.%Size(),6,"one row per supplier")
}

Method TestOneSupplierIsAbsorbed()
{
    set body=..Get("/v1/simulate/delay?supplier=SUP-0001",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.scope.name,"North Pole Confections","scope")
    do $$$AssertEquals(body.curve.%Get(7).lostLines,0,"the other suppliers make the same parts")
}

Method TestUnknownSupplierIs404()
{
    set body=..Get("/v1/simulate/delay?supplier=NOPE",.status)
    do $$$AssertEquals(status,404,"404")
    do $$$AssertEquals(body.error,"supplier_not_found","error code")
}

Method TestSimulationsRefusePost()
{
    do ..Request("POST","/api/rushdesk/v1/simulate/receipt",.status,.body)
    do $$$AssertTrue(status>=400,"the simulation is read-only")
}


Method TestNothingIsBlockedWhenEverythingArrivesOnTime()
{
    set body=..Get("/v1/shortage",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.blockedLines,0,"all lines can ship")
    do $$$AssertEquals(body.parts.%Size(),0,"no part is short")
}

Method TestASlipExposesTheShortPartAndItsSuppliers()
{
    set body=..Get("/v1/shortage?slipDays=7",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.slipDays,7,"slip echoed")
    do $$$AssertEquals(body.blockedLines,56,"lines blocked after a week")
    set part=body.parts.%Get(0)
    do $$$AssertEquals(part.item,"PART001","the scarce part")
    do $$$AssertEquals(part.freesAlone,56,"it is the only thing missing")
    do $$$AssertTrue(part.sources.%Size()>0,"suppliers that delivered it before")
    do $$$AssertEquals(part.sources.%Get(0).recoverLines,18,"lines an order today could still cover")
}

Method TestHoldingALotRanksTheLotsAndCostsOrders()
{
    set body=..Get("/v1/simulate/hold?item=PART002",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertEquals(body.candidates.%Get(0).label,"LOT-BC683E3B","the lot orders lean on most comes first")
    do $$$AssertEquals(body.candidates.%Get(0).lostLines,16,"lines it would cost")
    set body=..Get("/v1/simulate/hold?item=PART002&lot=LOT-BC683E3B",.status)
    do $$$AssertEquals(status,200,"200 for one lot")
    do $$$AssertEquals(body.loss.lines,16,"net lines lost")
    set body=..Get("/v1/simulate/hold?item=PART002&lot=NOPE",.status)
    do $$$AssertEquals(status,404,"unknown lot is 404")
    do $$$AssertEquals(body.error,"lot_not_found","error code")
}

Method TestTheTruckRankingNamesTheShipmentToChaseFirst()
{
    set body=..Get("/v1/simulate/trucks",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertTrue(body.helpful>0,"some shipments would free orders")
    set top=body.trucks.%Get(0)
    do $$$AssertTrue(top.gainValue>0,"the first one frees order value")
    do $$$AssertTrue(top.supplierName'="","with its supplier named")
    do $$$AssertTrue(top.parts.%Size()>0,"and its load")
}

Method TestAReceiptReportsTheMinimumItNeeds()
{
    set body=..Get("/v1/simulate/receipt?item=PART001&qty=300&arrives=2026-12-12&expires=2027-03-01",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertTrue((body.minimum.units>0)&&(body.minimum.units'>300),"the minimum is within the receipt")
    do $$$AssertEquals(body.minimum.saved,300-body.minimum.units,"saved units add up")
}

Method TestPurchasingThatCanWaitIsListedWithItsValue()
{
    set body=..Get("/v1/purchasing/covered",.status)
    do $$$AssertEquals(status,200,"200")
    do $$$AssertTrue(body.summary.parts>0,"some parts are covered")
    do $$$AssertTrue(body.summary.value>0,"with purchase value not yet shipped")
    do $$$AssertTrue(body.parts.%Get(0).purchaseLines.%Size()>0,"each with its purchase lines")
}

}
