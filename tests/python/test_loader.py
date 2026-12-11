import sqlite3

import pytest

from rushdesk import loader
from conftest import DATASET, _columns, make_executor


def test_coerce_blank_cells_become_null():
    assert loader.coerce("", "num") is None
    assert loader.coerce("   ", "ts") is None
    assert loader.coerce(None, None) is None


def test_coerce_timestamps_keep_the_time_and_pad_plain_dates():
    assert loader.coerce("2026-12-10", "ts") == "2026-12-10 00:00:00"
    assert loader.coerce("2026-12-10 09:00:00", "ts") == "2026-12-10 09:00:00"


def test_coerce_numbers_and_bits():
    assert loader.coerce("12.5", "num") == 12.5
    assert loader.coerce("YES", "bit") == 1
    assert loader.coerce("NO", "bit") == 0


def test_split_coordinates():
    assert loader.split_coordinates("40.26, -76.79") == ("40.26", "-76.79")
    assert loader.split_coordinates("") == (None, None)
    assert loader.split_coordinates("40.26") == (None, None)


def test_every_dataset_file_has_a_spec():
    import os
    files = {f for f in os.listdir(DATASET) if f.endswith(".csv")}
    assert files == {s.file for s in loader.SPECS}


def test_every_csv_header_is_mapped():
    for spec in loader.SPECS:
        header = loader.read_rows(f"{DATASET}/{spec.file}")[0].keys()
        missing = [h for h in header if h not in spec.columns]
        # ImageUrl in products.csv carries the currency code, not a URL: it is deliberately left out.
        assert missing in ([], ["ImageUrl"]), (spec.file, missing)


def test_row_counts_match_the_files(db):
    for spec in loader.SPECS:
        expected = len(loader.read_rows(f"{DATASET}/{spec.file}"))
        got = db.execute(f"SELECT COUNT(*) FROM SC_Data.{spec.table}").fetchone()[0]
        assert got == expected, spec.table


def test_empty_cells_are_not_inserted(db):
    # A shipment still on the road has no delivery date: the column stays NULL instead of an empty string.
    null_arrivals = db.execute(
        "SELECT COUNT(*) FROM SC_Data.SupplyShipment WHERE actualTimeOfArrival IS NULL").fetchone()[0]
    assert null_arrivals == 110


def test_shipments_know_their_purchase_order(db):
    missing = db.execute("SELECT COUNT(*) FROM SC_Data.SupplyShipment WHERE purchaseOrder IS NULL").fetchone()[0]
    assert missing == 0


def test_locations_get_latitude_and_longitude(db):
    lat, lon = db.execute("SELECT latitude, longitude FROM SC_Data.Location WHERE uid='LOC-WARE-001'").fetchone()
    assert (lat, lon) == ("40.264070", "-76.795410")


def test_a_second_load_adds_nothing(execute):
    counts = loader.load_all(DATASET, execute)
    assert set(counts.values()) == {0}


def test_load_into_empty_tables_then_clear():
    conn = sqlite3.connect(":memory:")
    conn.execute("ATTACH ':memory:' AS SC_Data")
    for spec in loader.SPECS:
        conn.execute(f"CREATE TABLE SC_Data.{spec.table} ({', '.join(_columns(spec))})")
    execute = make_executor(conn)
    counts = loader.load_all(DATASET, execute, only={"Supplier", "Location"})
    assert counts == {"Location": 17, "Supplier": 6}
    loader.clear_all(execute)
    assert conn.execute("SELECT COUNT(*) FROM SC_Data.Supplier").fetchone()[0] == 0


def test_a_missing_file_is_skipped(tmp_path):
    conn = sqlite3.connect(":memory:")
    conn.execute("ATTACH ':memory:' AS SC_Data")
    for spec in loader.SPECS:
        conn.execute(f"CREATE TABLE SC_Data.{spec.table} ({', '.join(_columns(spec))})")
    assert loader.load_all(str(tmp_path), make_executor(conn)) == {}
