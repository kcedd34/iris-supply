#!/usr/bin/env python3
"""Generates the RushDesk extension of the CrunchCo dataset (data/extended/*.csv).

The contest files describe orders, shipments and lots, but not where a lot sits in the warehouse, who to
call at a supplier, or how sensitive a product family is to damp air. Those three facts are what turn a
humidity forecast and a late shipment into a decision, so they are generated here, deterministically.

Usage: python3 scripts/generate_extended_dataset.py
"""
import csv
import os
import random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATASET = os.path.join(ROOT, "data", "dataset")
OUT = os.path.join(ROOT, "data", "extended")
SEED = 20261211

ZONES = [
    # uid, name, exposure (0 = sealed, 1 = open to outside air), note
    ("ZONE-DOCK", "Dock doors", 0.85, "Roll-up doors open all day during the rush"),
    ("ZONE-RECV", "Receiving staging", 0.65, "Pallets wait here before put-away"),
    ("ZONE-A", "Aisle A", 0.35, "Rack aisle next to the dock wall"),
    ("ZONE-B", "Aisle B", 0.30, "Rack aisle, interior"),
    ("ZONE-PACK", "Packing line", 0.25, "Basket assembly, heated"),
    ("ZONE-CAGE", "Climate cage", 0.05, "Sealed, dehumidified"),
]
# Share of lots per zone for sensitive and for ordinary goods: the dock and receiving hold the freshest stock.
ZONE_WEIGHTS = {
    "soft": [("ZONE-DOCK", 22), ("ZONE-RECV", 22), ("ZONE-A", 22), ("ZONE-B", 14), ("ZONE-PACK", 12), ("ZONE-CAGE", 8)],
    "other": [("ZONE-DOCK", 10), ("ZONE-RECV", 14), ("ZONE-A", 24), ("ZONE-B", 28), ("ZONE-PACK", 16), ("ZONE-CAGE", 8)],
}
# Sensitivity of a product family to damp air: 1 = goes stale or sticky fast.
SENSITIVITY = [
    ("Baked", 1.0, "Cookies and gingerbread go soft"),
    ("Peppermint", 0.9, "Candy canes and bark turn sticky"),
    ("Pretzels", 0.9, "Pretzels lose their snap"),
    ("Popcorn", 0.8, "Caramel popcorn softens"),
    ("Bars", 0.7, "Granola bars soften"),
    ("Cocoa", 0.6, "Cocoa mix clumps"),
    ("Confection", 0.4, "Chocolate blooms when it condenses"),
    ("Roasted", 0.3, "Roasted nuts keep well"),
    ("Packaging", 0.2, "Cardboard warps"),
]
CONTACTS = {
    "SUP-0001": ("Nora Winter", "Account manager", "717-555-0141", "nora.winter@northpole.example"),
    "SUP-0002": ("Marcus Doughty", "Dispatch lead", "717-555-0142", "dispatch@goldenoven.example"),
    "SUP-0003": ("Elena Ridge", "Customer success", "717-555-0143", "elena@cocoaridge.example"),
    "SUP-0004": ("Sam Holloway", "Logistics", "717-555-0144", "logistics@harvesthollow.example"),
    "SUP-0005": ("Priya Prairie", "Operations manager", "717-555-0145", "ops@prairiecrunch.example"),
    "SUP-0006": ("Tom Ribbon", "Sales desk", "717-555-0146", "orders@ribbonbox.example"),
}


def read(name):
    with open(os.path.join(DATASET, name), newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def write(name, header, rows):
    with open(os.path.join(OUT, name), "w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(header)
        writer.writerows(rows)


def main():
    os.makedirs(OUT, exist_ok=True)
    rng = random.Random(SEED)
    families = {p["ID"]: p["Family"] for p in read("products.csv")}
    sensitivity = {family: value for family, value, _ in SENSITIVITY}

    write("warehouseZones.csv", ["ID", "Name", "Exposure", "Note"], [(z[0], z[1], z[2], z[3]) for z in ZONES])
    write("humiditySensitivity.csv", ["Family", "Sensitivity", "Effect"], SENSITIVITY)

    placements = []
    for lot in read("productInventory.csv"):
        kind = "soft" if sensitivity.get(families.get(lot["ProductId"], ""), 0) >= 0.6 else "other"
        zones, weights = zip(*ZONE_WEIGHTS[kind])
        zone = rng.choices(zones, weights=weights)[0]
        bay = f"{zone.split('-')[1][:1]}{rng.randint(1, 24):02d}-{rng.randint(1, 4)}"
        placements.append((f"PLC-{lot['id'][:8]}", lot["id"], zone, bay))
    write("lotPlacements.csv", ["ID", "InventoryId", "ZoneId", "Bay"], placements)

    suppliers = read("suppliers.csv")
    write(
        "supplierContacts.csv",
        ["ID", "SupplierId", "ContactName", "Role", "Phone", "Email"],
        [(f"CNT-{s['ID']}", s["ID"], *CONTACTS[s["ID"]]) for s in suppliers],
    )
    print(f"zones={len(ZONES)} placements={len(placements)} contacts={len(suppliers)} sensitivity={len(SENSITIVITY)}")


if __name__ == "__main__":
    main()
