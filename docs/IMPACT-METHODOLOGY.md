# Impact methodology

Clear Cart's kilogram and CO₂e figures are **estimates**. They are not a measurement of food diverted in Bangladesh, not a life-cycle assessment of this marketplace, and not a certification.

The code lives in `src/lib/impact.ts`. Homepage totals, product estimates, and the account rescue profile all use `FOOD_WASTE_CO2E_PER_KG` and `wasteKgForQuantity` from that module. There is not a second factor.

## What is counted

- Only orders with status `confirmed` or `delivered` count as achieved impact. Pending and cancelled orders do not.
- Only the category `Groceries & Food` contributes waste mass or CO₂e. Electronics, fashion, books, and furniture contribute zero.
- Money saved is the difference between the original price stored on the order line and the price the buyer pays. Missing original prices do not invent savings.
- A separate "potential" catalog figure uses stock that is currently listed. The UI treats that as not yet achieved.

## Mass

- If the line is sold by the kilogram, the quantity is the mass.
- If the line is sold by the piece, each piece is assumed to weigh **0.5 kg** (`ESTIMATED_FOOD_PIECE_KG`). That is a single placeholder. It is wrong for a spice sachet and wrong for a 5 kg rice bag. It is labelled as an assumption, not a weighed product.

## CO₂e factor

`FOOD_WASTE_CO2E_PER_KG` is **2.5**.

Why 2.5, and why it is still an estimate:

- FAO's food wastage footprint reported **3.3 Gt CO₂eq for 2007, excluding land-use change**, against about **1.3 Gt** of food wastage. Dividing those two published figures is about 2.5 kg CO₂e per kg. That division is arithmetic on a global average, not a Bangladesh factor and not a Clear Cart measurement. Source: https://www.fao.org/fileadmin/templates/nr/sustainability_pathways/docs/FWF_and_climate_change.pdf
- Too Good To Go's current methodology page states that rescuing **1 kg of food helps avoid 2.7 kg of CO₂e**, from a life-cycle assessment by Mérieux NutriSciences | Blonk (2024). They also assume the food was surplus, that about 90% is eaten, and that the buyer does not buy an equivalent item. Source: https://www.toogoodtogo.com/en-gb/about-us/our-impact-calculation
- WRAP's UK household food and drink waste figures for 2022 (6.0 million tonnes and about 16 million tonnes CO₂e) imply roughly 2.7 kg CO₂e per kg for that UK mix. Meat and fish dominate emissions relative to their weight, so one factor for every food is coarse. Source: https://www.wrap.ngo/sites/default/files/2025-07/WRAP-Household-Food-and-Drink-Waste-in-the-United-Kingdom-2022.pdf
- Replate in India publishes about **0.8 kg CO₂e per bag** and says the number is an estimate. Source: https://tryreplate.com/

Clear Cart uses 2.5 because it sits next to the FAO global average described above. It does **not** use Too Good To Go's 2.7 figure, and it does not claim their study applies here. The factor is not Bangladesh-specific. It assumes a completed food order stands in for food that would otherwise have been wasted, which is a modelling choice, not something this app observes.

## What the UI should say

Call the number an estimate. The component shoppers see is `EstimatedCo2Impact`. An older name, `VerifiedCo2Impact`, remains only as a deprecated alias and does not mean the figure was verified.

## What would make the number stronger

Weighed lines instead of 0.5 kg per piece, a food-type factor instead of one global number, and a count of orders that were actually received and eaten. None of that is in the data model today.
