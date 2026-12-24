/* Rooms -> floor area. Plain data and maths (no React), so it can be unit-tested.
   Typical sizes are ours, written down in docs/rooms.md. */

// m2: typical size of one; per: the count is of seats, beds or desks rather than rooms
export const ROOMSETS = {
  home: { extra: 1.15, rooms: [
    ['bed', 'Bedroom', 11], ['hall', 'Hall or living room', 16], ['kitchen', 'Kitchen', 7], ['bath', 'Bathroom or toilet', 4],
    ['dining', 'Dining room', 9], ['study', 'Study or extra room', 9]], start: { bed: 2, hall: 1, kitchen: 1, bath: 1 } },
  school: { extra: 1.3, rooms: [
    ['class', 'Classroom', 55], ['lab', 'Laboratory', 70], ['staff', 'Staff room', 30], ['office', 'Office', 20],
    ['library', 'Library', 120], ['hall', 'Hall or auditorium', 250], ['canteen', 'Canteen', 80], ['toilet', 'Toilet block', 20]],
    start: { class: 10, lab: 2, staff: 1, office: 1, toilet: 2 } },
  office: { extra: 1.25, rooms: [
    ['desk', 'Desks in open seating', 6, 'desk'], ['cabin', 'Cabin', 12], ['meeting', 'Meeting room', 20], ['reception', 'Reception', 25],
    ['pantry', 'Pantry', 10], ['server', 'Server room', 12], ['toilet', 'Toilet', 12]],
    start: { desk: 20, cabin: 2, meeting: 1, reception: 1, pantry: 1, toilet: 2 } },
  shop: { extra: 1.1, rooms: [
    ['floor', 'Shop floor', 40], ['seat', 'Seats for customers', 1.6, 'seat'], ['kitchen', 'Kitchen', 15], ['store', 'Store room', 10], ['toilet', 'Toilet', 4]],
    start: { floor: 1, store: 1 } },
  clinic: { extra: 1.3, rooms: [
    ['consult', 'Consulting room', 12], ['bed', 'Beds for patients', 9, 'bed'], ['ot', 'Operation theatre', 35], ['lab', 'Laboratory', 25],
    ['pharmacy', 'Pharmacy', 15], ['waiting', 'Waiting area', 30], ['toilet', 'Toilet', 10]],
    start: { consult: 3, waiting: 1, pharmacy: 1, toilet: 2 } },
  hostel: { extra: 1.25, rooms: [
    ['room', 'Room with its own bathroom', 16], ['shared', 'Room, shared bathroom', 12], ['dorm', 'Beds in dormitories', 5, 'bed'],
    ['bathblock', 'Bathroom block', 20], ['mess', 'Dining hall', 100], ['kitchen', 'Kitchen', 40], ['common', 'Common room', 40]],
    start: { room: 30, mess: 1, kitchen: 1, common: 1 } },
  hall: { extra: 1.2, rooms: [
    ['main', 'Main hall, gym floor or court', 300], ['change', 'Changing room', 20], ['office', 'Office', 15], ['cafe', 'Café', 40], ['toilet', 'Toilet', 15]],
    start: { main: 1, change: 2, office: 1, toilet: 2 } },
  public: { extra: 1.25, rooms: [
    ['office', 'Office room', 20], ['hall', 'Hall', 150], ['reading', 'Reading or service area', 100], ['records', 'Record room', 30],
    ['waiting', 'Waiting area', 30], ['toilet', 'Toilet', 15]],
    start: { office: 5, waiting: 1, toilet: 2 } },
  other: { extra: 1.2, rooms: [
    ['room', 'Room', 20], ['hall', 'Hall', 150], ['office', 'Office', 15], ['toilet', 'Toilet', 12]],
    start: { room: 5, toilet: 2 } },
}
// the model's building types -> which rooms to ask about (Industrial & storage: sheds, so area only)
export const SET_FOR = {
  Education: 'school', Office: 'office', 'Retail & food': 'shop', Healthcare: 'clinic', 'Lodging & dormitory': 'hostel',
  'Recreation & assembly': 'hall', 'Public services': 'public', Other: 'other', House: 'home', Home: 'home',
}
export const SIZE = { small: 0.75, typical: 1, large: 1.35 }

export function roomsArea(set, counts, size = 'typical') {
  const s = ROOMSETS[set]
  if (!s) return 0
  const net = s.rooms.reduce((t, [id, , m2]) => t + (Number(counts?.[id]) || 0) * m2, 0)
  return net * s.extra * SIZE[size]
}

