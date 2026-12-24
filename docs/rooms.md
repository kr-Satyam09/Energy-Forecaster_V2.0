# Size by rooms

Most people don't know their floor area. They do know how many rooms there are. So every form that needs a size now starts with **Count the rooms**. "I know the area" is one tap away.

## How the area is worked out

1. Each room counts at a typical size for its kind (below). For desks, seats and beds the count is of those, not of rooms.
2. The rooms are added up, then multiplied by an **extra** factor for walls, corridors, stairs and lift shafts. The floor area that architects and bills use includes those.
3. "Rooms are mostly smaller / typical / larger" multiplies everything by 0.75 / 1 / 1.35.

These sizes are **our own typical values for Indian buildings, not a standard**. They are meant to get within about a third of the real area, which is enough: without a bill the forecast's range is far wider than that, and with a bill the bill sets the level, not the area.

## Typical sizes (m²)

**home** (extra ×1.15)  
Bedroom 11, Hall or living room 16, Kitchen 7, Bathroom or toilet 4, Dining room 9, Study or extra room 9

**school** (extra ×1.3)  
Classroom 55, Laboratory 70, Staff room 30, Office 20, Library 120, Hall or auditorium 250, Canteen 80, Toilet block 20

**office** (extra ×1.25)  
Desks in open seating 6 per desk, Cabin 12, Meeting room 20, Reception 25, Pantry 10, Server room 12, Toilet 12

**shop** (extra ×1.1)  
Shop floor 40, Seats for customers 1.6 per seat, Kitchen 15, Store room 10, Toilet 4

**clinic** (extra ×1.3)  
Consulting room 12, Beds for patients 9 per bed, Operation theatre 35, Laboratory 25, Pharmacy 15, Waiting area 30, Toilet 10

**hostel** (extra ×1.25)  
Room with its own bathroom 16, Room, shared bathroom 12, Beds in dormitories 5 per bed, Bathroom block 20, Dining hall 100, Kitchen 40, Common room 40

**hall** (extra ×1.2)  
Main hall, gym floor or court 300, Changing room 20, Office 15, Café 40, Toilet 15

**public** (extra ×1.25)  
Office room 20, Hall 150, Reading or service area 100, Record room 30, Waiting area 30, Toilet 15

**other** (extra ×1.2)  
Room 20, Hall 150, Office 15, Toilet 12

## Which building types use which rooms

Education → school, Office → office, Retail & food → shop, Healthcare → clinic, Lodging & dormitory → hostel, Recreation & assembly → hall, Public services → public, Other → other. **Industrial & storage** is sheds and halls, so it asks for the area (with the length × width helper).

## Example

A flat with 2 bedrooms, a hall, a kitchen and a bathroom: (2×11 + 16 + 7 + 4) × 1.15 ≈ **56 m²** (about 600 ft²). The test `frontend/tests/rooms.test.js` checks this case.
