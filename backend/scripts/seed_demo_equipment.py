"""Seed realistic demo agricultural equipment, seeds, fertilizers, and company-sponsored offers."""

import asyncio
from datetime import datetime, timezone

from beanie import init_beanie
from motor.motor_asyncio import AsyncIOMotorClient

from app.core.config import settings
from app.models.equipment import Equipment
from app.models.user import User


DEMO_EQUIPMENT = [
    {
        "name": "Mahindra 575 DI XP Plus Tractor (47 HP)",
        "category": "tractor",
        "brand": "Mahindra",
        "condition": "new",
        "price": 685000.0,
        "negotiable": True,
        "discount_percent": 10.0,
        "is_company_offer": True,
        "sponsor_company": "Mahindra Farm Equipment",
        "reward_points_discount": 500,
        "location": "Shivamogga, Karnataka",
        "contact_phone": "+91 98450 11223",
        "description": "47 HP, 4-cylinder ELS engine, dual clutch, 1500 kg hydraulic lift capacity. Exclusive 10% registered farmer subsidy offer.",
    },
    {
        "name": "Kubota Combine Harvester DC-68G",
        "category": "harvester",
        "brand": "Kubota",
        "condition": "refurbished",
        "price": 1250000.0,
        "negotiable": True,
        "discount_percent": 5.0,
        "is_company_offer": True,
        "sponsor_company": "Kubota Agri India",
        "reward_points_discount": 1000,
        "location": "Davanagere, Karnataka",
        "contact_phone": "+91 98450 22334",
        "description": "High-efficiency paddy and wheat combine harvester, dealer-inspected with 1-year powertrain warranty.",
    },
    {
        "name": "Jain Drip Irrigation 1-Acre Complete Kit",
        "category": "irrigation",
        "brand": "Jain Irrigation",
        "condition": "new",
        "price": 28000.0,
        "negotiable": False,
        "discount_percent": 15.0,
        "is_company_offer": True,
        "sponsor_company": "Jain Irrigation Systems",
        "reward_points_discount": 200,
        "location": "Belagavi, Karnataka",
        "contact_phone": "+91 98450 33445",
        "description": "Inline 16mm drip lateral, screen filter, venturi injector, and fittings for 1 acre of tomato, onion, or cotton.",
    },
    {
        "name": "Neptune 16L Dual-Motor Battery Knapsack Sprayer",
        "category": "sprayer",
        "brand": "Neptune",
        "condition": "new",
        "price": 3850.0,
        "negotiable": False,
        "discount_percent": 12.0,
        "is_company_offer": True,
        "sponsor_company": "Neptune Fairdeal",
        "reward_points_discount": 150,
        "location": "Hubballi, Karnataka",
        "contact_phone": "+91 98450 44556",
        "description": "12V 12Ah lithium battery, 4 nozzles included, 6-hour continuous spray backup.",
    },
    {
        "name": "Honda FJ500 Power Weeder & Mini Tiller",
        "category": "tools",
        "brand": "Honda",
        "condition": "used",
        "price": 39500.0,
        "negotiable": True,
        "discount_percent": 0.0,
        "is_company_offer": False,
        "sponsor_company": None,
        "reward_points_discount": 250,
        "location": "Mysuru, Karnataka",
        "contact_phone": "+91 98450 55667",
        "description": "163cc 4-stroke engine, lightly used for 1 season, ideal for inter-cultivation in vegetable and sugarcane plots.",
    },
    {
        "name": "Mahyco Hybrid Tomato Seeds (500g F1 Pack)",
        "category": "seeds",
        "brand": "Mahyco",
        "condition": "new",
        "price": 1800.0,
        "negotiable": False,
        "discount_percent": 20.0,
        "is_company_offer": True,
        "sponsor_company": "Mahyco Seeds",
        "reward_points_discount": 100,
        "location": "Bengaluru, Karnataka",
        "contact_phone": "+91 98450 66778",
        "description": "High-yield, disease-tolerant F1 hybrid tomato seeds with 92% germination rate.",
    },
    {
        "name": "IFFCO Nano Urea + Organic NPK 19:19:19 Combo",
        "category": "fertilizer",
        "brand": "IFFCO",
        "condition": "new",
        "price": 2400.0,
        "negotiable": False,
        "discount_percent": 15.0,
        "is_company_offer": True,
        "sponsor_company": "IFFCO Cooperative",
        "reward_points_discount": 120,
        "location": "Shivamogga, Karnataka",
        "contact_phone": "+91 98450 77889",
        "description": "2x 500ml Nano Urea bottles + 5kg water-soluble NPK 19:19:19 for foliar spray and fertigation.",
    },
    {
        "name": "Stihl Heavy-Duty Brush Cutter & Harvest Tool Kit",
        "category": "tools",
        "brand": "Stihl",
        "condition": "new",
        "price": 16500.0,
        "negotiable": True,
        "discount_percent": 8.0,
        "is_company_offer": True,
        "sponsor_company": "Stihl India",
        "reward_points_discount": 150,
        "location": "Dharwad, Karnataka",
        "contact_phone": "+91 98450 88990",
        "description": "2-stroke brush cutter with paddy guard, circular blade, and nylon trimmer head.",
    },
]


async def seed_demo_equipment() -> None:
    client = AsyncIOMotorClient(settings.MONGODB_URL)
    db = client[settings.MONGODB_DB_NAME]
    await init_beanie(database=db, document_models=[Equipment, User])

    existing_names = {e.name for e in await Equipment.find_all().to_list()}
    seller = await User.find_one(User.role == "admin") or await User.find_one()
    seller_id = str(seller.id) if seller else "demo-seller"
    seller_name = (
        (seller.business_name or seller.full_name)
        if seller
        else "AgriConnect Partner Store"
    )

    now = datetime.now(timezone.utc)
    inserted = 0
    for item in DEMO_EQUIPMENT:
        if item["name"] in existing_names:
            continue
        eq = Equipment(
            seller_id=seller_id,
            seller_name=item.get("sponsor_company") or seller_name,
            name=item["name"],
            description=item["description"],
            category=item["category"],
            brand=item["brand"],
            condition=item["condition"],
            price=item["price"],
            negotiable=item["negotiable"],
            discount_percent=item["discount_percent"],
            is_company_offer=item["is_company_offer"],
            sponsor_company=item["sponsor_company"],
            reward_points_discount=item["reward_points_discount"],
            location=item["location"],
            contact_phone=item["contact_phone"],
            status="available",
            created_at=now,
            updated_at=now,
        )
        await eq.insert()
        inserted += 1

    total = await Equipment.count()
    print(f"Seeded {inserted} demo equipment items. Total equipment in DB: {total}")


if __name__ == "__main__":
    asyncio.run(seed_demo_equipment())
