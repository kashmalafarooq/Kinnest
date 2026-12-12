/**
 * Kinnest: demo data.
 *
 * A fictional sample family so the app can be explored and demonstrated
 * immediately. All dates are generated relative to *today*, so the dashboard
 * always shows a realistic mix of upcoming, due and overdue items.
 *
 * Names, doctors and businesses are invented. The emergency numbers are the
 * public Pakistani services (Rescue 1122, Police 15, Edhi 115), matching the
 * default PKR currency; edit them in Emergency Contacts for other countries.
 */

import { addDaysISO, todayISO, toISODate } from "./format.js";

const HOUR = 3600 * 1000;

export function createDemoData() {
  const today = todayISO();
  const d = (n) => addDaysISO(today, n);
  const now = Date.now();
  const ago = (hours) => now - hours * HOUR;

  /* ---------------- Members (stable ids so other records can reference them) */
  const members = [
    { id: "mem_sara", name: "Sara Rahman", relation: "Mother", color: "terracotta", phone: "+92 300 1234567", email: "sara@example.com", birthday: yearsAgo(38, 24), notes: "Manages the family budget." },
    { id: "mem_imran", name: "Imran Rahman", relation: "Father", color: "slate", phone: "+92 301 7654321", email: "imran@example.com", birthday: yearsAgo(42, 61), notes: "" },
    { id: "mem_zara", name: "Zara Rahman", relation: "Daughter", color: "rose", phone: "+92 302 1112233", email: "", birthday: yearsAgo(15, 4), notes: "Grade 10 · loves painting." },
    { id: "mem_ali", name: "Ali Rahman", relation: "Son", color: "sage", phone: "", email: "", birthday: yearsAgo(9, 140), notes: "Grade 4 · football on Saturdays." },
    { id: "mem_nasreen", name: "Nasreen Begum", relation: "Grandmother", color: "ochre", phone: "+92 333 9988776", email: "", birthday: yearsAgo(71, 212), notes: "Blood-pressure medication every morning." },
  ];

  /** A birthday `years` ago, shifted `offsetDays` from today (so it comes up soon). */
  function yearsAgo(years, offsetDays) {
    const date = new Date();
    date.setDate(date.getDate() + offsetDays);
    date.setFullYear(date.getFullYear() - years);
    return toISODate(date);
  }

  /* ---------------- Groceries */
  const groceries = [
    { name: "Fresh milk", category: "Dairy", quantity: 4, unit: "L", price: 880, purchased: false, notes: "Full cream", addedBy: "mem_sara" },
    { name: "Basmati rice", category: "Pantry", quantity: 5, unit: "kg", price: 2250, purchased: false, notes: "", addedBy: "mem_sara" },
    { name: "Eggs", category: "Dairy", quantity: 2, unit: "dozen", price: 720, purchased: true, purchasedAt: ago(20), addedBy: "mem_imran" },
    { name: "Tomatoes", category: "Produce", quantity: 2, unit: "kg", price: 360, purchased: false, addedBy: "mem_sara" },
    { name: "Bananas", category: "Produce", quantity: 1, unit: "dozen", price: 240, purchased: true, purchasedAt: ago(20), addedBy: "mem_ali" },
    { name: "Whole-wheat bread", category: "Bakery", quantity: 2, unit: "loaves", price: 400, purchased: false, addedBy: "mem_zara" },
    { name: "Chicken breast", category: "Meat & Fish", quantity: 1.5, unit: "kg", price: 1650, purchased: false, notes: "Boneless", addedBy: "mem_sara" },
    { name: "Green tea", category: "Beverages", quantity: 1, unit: "box", price: 650, purchased: false, addedBy: "mem_nasreen" },
    { name: "Dishwashing liquid", category: "Household", quantity: 2, unit: "bottles", price: 760, purchased: true, purchasedAt: ago(26), addedBy: "mem_imran" },
    { name: "Yogurt", category: "Dairy", quantity: 2, unit: "kg", price: 560, purchased: false, addedBy: "mem_sara" },
    { name: "Cooking oil", category: "Pantry", quantity: 5, unit: "L", price: 2900, purchased: false, notes: "Canola", addedBy: "mem_sara" },
    { name: "Toothpaste", category: "Personal Care", quantity: 2, unit: "tubes", price: 520, purchased: false, addedBy: "mem_zara" },
  ];

  /* ---------------- Expenses: this month + five previous months for trends */
  const expenseTemplates = [
    { day: 1, title: "House rent", amount: 45000, category: "Rent & Housing", paymentMethod: "Bank transfer" },
    { day: 3, title: "School fees", amount: 18500, category: "Education", paymentMethod: "Bank transfer" },
    { day: 5, title: "Monthly groceries", amount: 14200, category: "Groceries", paymentMethod: "Debit card" },
    { day: 8, title: "Electricity bill", amount: 9800, category: "Bills & Utilities", paymentMethod: "Mobile wallet" },
    { day: 9, title: "Fuel", amount: 7500, category: "Transport", paymentMethod: "Cash" },
    { day: 12, title: "Internet & phone", amount: 4200, category: "Bills & Utilities", paymentMethod: "Mobile wallet" },
    { day: 14, title: "Pharmacy", amount: 3100, category: "Health", paymentMethod: "Cash" },
    { day: 17, title: "Weekend dinner out", amount: 6400, category: "Dining Out", paymentMethod: "Credit card" },
    { day: 20, title: "Vegetables & fruit", amount: 3900, category: "Groceries", paymentMethod: "Cash" },
    { day: 23, title: "Gas bill", amount: 2600, category: "Bills & Utilities", paymentMethod: "Mobile wallet" },
    { day: 26, title: "Kids' clothes", amount: 8200, category: "Shopping", paymentMethod: "Credit card" },
  ];
  const expenses = [];
  const base = new Date();
  for (let m = 0; m < 6; m++) {
    const month = new Date(base.getFullYear(), base.getMonth() - m, 1);
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const variance = [1, 0.94, 1.07, 0.9, 1.03, 0.97][m];
    for (const t of expenseTemplates) {
      if (m === 0 && t.day > base.getDate()) continue; // nothing in the future
      const day = Math.min(t.day, daysInMonth);
      const fixed = ["Rent & Housing", "Education"].includes(t.category);
      expenses.push({
        title: t.title,
        amount: fixed ? t.amount : Math.round((t.amount * variance) / 10) * 10,
        category: t.category,
        paymentMethod: t.paymentMethod,
        date: toISODate(new Date(month.getFullYear(), month.getMonth(), day)),
        memberId: t.category === "Education" || t.category === "Transport" ? "mem_imran" : "mem_sara",
        description: "",
      });
    }
  }

  /* ---------------- Calendar events */
  const events = [
    { title: "Family dinner at Nani's", date: d(0), startTime: "20:00", endTime: "22:00", category: "Family", location: "Gulberg", memberIds: ["mem_sara", "mem_imran", "mem_zara", "mem_ali", "mem_nasreen"], description: "Bring dessert." },
    { title: "Ali's football practice", date: d(1), startTime: "16:30", endTime: "18:00", category: "Sports", location: "Community ground", memberIds: ["mem_ali", "mem_imran"] },
    { title: "Parent–teacher meeting", date: d(3), startTime: "10:00", endTime: "11:00", category: "School", location: "City School", memberIds: ["mem_sara", "mem_zara"] },
    { title: "Zara's art exhibition", date: d(6), startTime: "17:00", endTime: "19:00", category: "School", location: "Alhamra Arts Council", memberIds: ["mem_zara", "mem_sara", "mem_imran"] },
    { title: "Car service", date: d(8), startTime: "09:30", category: "Errands", memberIds: ["mem_imran"] },
    { title: "Cousins' weekend visit", date: d(12), allDay: true, category: "Family", memberIds: ["mem_sara", "mem_imran", "mem_zara", "mem_ali"] },
    { title: "Grocery run", date: d(-2), startTime: "18:00", category: "Errands", memberIds: ["mem_sara"] },
    { title: "Movie night", date: d(-5), startTime: "21:00", category: "Family", memberIds: ["mem_zara", "mem_ali"] },
  ];

  /* ---------------- Chores & tasks */
  const tasks = [
    { title: "Take out the recycling", type: "chore", dueDate: d(0), priority: "low", memberIds: ["mem_ali"] },
    { title: "Pay school fee voucher", type: "task", dueDate: d(-1), priority: "high", memberIds: ["mem_imran"], description: "Due at the bank before 3 PM." },
    { title: "Water the plants", type: "chore", dueDate: d(0), priority: "low", memberIds: ["mem_zara"], completed: true, completedAt: ago(3) },
    { title: "Deep-clean the kitchen", type: "chore", dueDate: d(2), priority: "medium", memberIds: ["mem_sara", "mem_zara"] },
    { title: "Renew car insurance", type: "task", dueDate: d(5), priority: "high", memberIds: ["mem_imran"] },
    { title: "Fold the laundry", type: "chore", dueDate: d(-2), priority: "medium", memberIds: ["mem_zara", "mem_ali"] },
    { title: "Book Nani's eye check-up", type: "task", dueDate: d(1), priority: "medium", memberIds: ["mem_sara"] },
    { title: "Vacuum the living room", type: "chore", dueDate: d(-1), priority: "low", memberIds: ["mem_ali"], completed: true, completedAt: ago(28) },
    { title: "Fix the leaking bathroom tap", type: "task", dueDate: d(4), priority: "medium", memberIds: ["mem_imran"] },
    { title: "Plan weekend menu", type: "chore", dueDate: d(3), priority: "low", memberIds: ["mem_sara"], completed: true, completedAt: ago(30) },
  ];

  /* ---------------- Reminders */
  const reminders = [
    { title: "Pay electricity bill", date: d(1), time: "10:00", category: "Bills", memberIds: ["mem_imran"], notes: "Use the mobile wallet." },
    { title: "Ali's lunch box", date: d(1), time: "07:15", category: "School", memberIds: ["mem_sara"] },
    { title: "Call the plumber", date: d(0), time: "17:00", category: "Home", memberIds: ["mem_imran"] },
    { title: "Zara's tuition fee", date: d(4), time: "09:00", category: "Bills", memberIds: ["mem_sara"] },
    { title: "Return library books", date: d(-1), time: "16:00", category: "Errands", memberIds: ["mem_zara"], completed: true },
    { title: "Order Nani's medicine refill", date: d(2), time: "11:00", category: "Health", memberIds: ["mem_sara"] },
  ];

  /* ---------------- Documents (metadata only: files are uploaded by the user) */
  const documents = [
    { title: "Family registration certificate", category: "Identity", memberId: "", notes: "Original in the blue folder." },
    { title: "House rent agreement", category: "Property", memberId: "mem_imran", expiryDate: d(200), notes: "Renewal due next year." },
    { title: "Car insurance policy", category: "Insurance", memberId: "mem_imran", expiryDate: d(5) },
    { title: "Zara's Grade 9 result card", category: "Education", memberId: "mem_zara" },
    { title: "Nani's medical reports", category: "Medical", memberId: "mem_nasreen", notes: "Latest blood work." },
    { title: "Health insurance card", category: "Insurance", memberId: "mem_sara", expiryDate: d(320) },
  ];

  /* ---------------- Medicines */
  const medicines = [
    { name: "Amlodipine", dosage: "5 mg · 1 tablet", frequency: "Once daily (morning)", memberId: "mem_nasreen", startDate: d(-120), endDate: "", stock: 4, refillAt: 7, refillDate: d(3), notes: "Blood pressure. Take after breakfast." },
    { name: "Vitamin D3", dosage: "1 drop", frequency: "Once daily", memberId: "mem_ali", startDate: d(-30), endDate: d(60), stock: 40, refillAt: 10, notes: "" },
    { name: "Cetirizine", dosage: "10 mg · 1 tablet", frequency: "As needed", memberId: "mem_zara", startDate: d(-10), endDate: d(20), stock: 9, refillAt: 4, notes: "For seasonal allergy." },
  ];

  /* ---------------- Medical appointments */
  const appointments = [
    { title: "Cardiology follow-up", doctor: "Dr. Hina Qureshi", specialty: "Cardiologist", hospital: "City Care Hospital", address: "Main Boulevard", phone: "+92 42 1234 5678", date: d(4), time: "11:30", memberId: "mem_nasreen", status: "upcoming", notes: "Bring the last ECG report." },
    { title: "Dental check-up", doctor: "Dr. Omar Siddiqui", specialty: "Dentist", hospital: "Smile Dental Clinic", date: d(9), time: "17:00", memberId: "mem_ali", status: "upcoming" },
    { title: "Annual physical", doctor: "Dr. Ayesha Malik", specialty: "General physician", hospital: "Family Health Centre", date: d(-21), time: "10:00", memberId: "mem_imran", status: "completed", notes: "All results normal." },
    { title: "Allergy consultation", doctor: "Dr. Ayesha Malik", specialty: "General physician", hospital: "Family Health Centre", date: d(-11), time: "15:30", memberId: "mem_zara", status: "completed" },
  ];

  /* ---------------- Household inventory */
  const inventory = [
    { name: "Rice (backup stock)", category: "Kitchen", quantity: 3, unit: "kg", minQuantity: 5, location: "Pantry", condition: "Good" },
    { name: "Laundry detergent", category: "Cleaning", quantity: 1, unit: "packs", minQuantity: 2, location: "Utility room", condition: "Good" },
    { name: "Toilet paper", category: "Toiletries", quantity: 12, unit: "rolls", minQuantity: 6, location: "Bathroom cabinet", condition: "Good" },
    { name: "LED bulbs", category: "Household", quantity: 2, unit: "pcs", minQuantity: 4, location: "Store room", condition: "New" },
    { name: "First-aid kit", category: "Household", quantity: 1, unit: "kit", minQuantity: 1, location: "Kitchen drawer", condition: "Good", notes: "Check expiry of antiseptic." },
    { name: "Washing machine", category: "Appliances", quantity: 1, unit: "pcs", location: "Utility room", purchaseDate: d(-900), condition: "Fair", notes: "Spin cycle is noisy." },
    { name: "Microwave oven", category: "Appliances", quantity: 1, unit: "pcs", location: "Kitchen", purchaseDate: d(-400), condition: "Good" },
    { name: "Dining chairs", category: "Furniture", quantity: 6, unit: "pcs", location: "Dining room", purchaseDate: d(-1500), condition: "Good" },
    { name: "Drill machine", category: "Tools", quantity: 1, unit: "pcs", location: "Store room", purchaseDate: d(-700), condition: "Good" },
    { name: "Hand soap", category: "Toiletries", quantity: 2, unit: "bottles", minQuantity: 3, location: "Bathroom cabinet", condition: "New" },
    { name: "Wi-Fi router", category: "Electronics", quantity: 1, unit: "pcs", location: "Lounge", purchaseDate: d(-300), condition: "Good" },
    { name: "Ceiling fan (spare)", category: "Appliances", quantity: 1, unit: "pcs", location: "Store room", condition: "Needs repair" },
  ];

  /* ---------------- Important dates (member birthdays are added automatically) */
  const dates = [
    { title: "Sara & Imran's wedding anniversary", type: "anniversary", date: yearsAgo(17, 19), memberIds: ["mem_sara", "mem_imran"], notes: "Dinner reservation?" },
    { title: "Uncle Bilal's birthday", type: "birthday", date: yearsAgo(46, 33), memberIds: [], notes: "Call in the morning." },
    { title: "Moved into our home", type: "occasion", date: yearsAgo(6, 48), memberIds: [], notes: "" },
    { title: "Zara's board exams begin", type: "event", date: d(75), recurring: false, memberIds: ["mem_zara"], notes: "" },
  ];

  /* ---------------- Emergency contacts */
  const contacts = [
    { name: "Rescue 1122", relationship: "Ambulance & fire", category: "Emergency services", phone: "1122", favorite: true },
    { name: "Police", relationship: "Police emergency", category: "Emergency services", phone: "15", favorite: true },
    { name: "Edhi Ambulance", relationship: "Ambulance", category: "Emergency services", phone: "115" },
    { name: "Dr. Ayesha Malik", relationship: "Family doctor", category: "Medical", phone: "+92 300 5550101", phone2: "+92 42 3555 0101", address: "Family Health Centre, Model Town", notes: "Clinic hours 5–9 PM." },
    { name: "Khalid (neighbour)", relationship: "Neighbour", category: "Neighbours", phone: "+92 321 5550202", address: "House 14, same street", notes: "Has a spare key." },
    { name: "Bilal Rahman", relationship: "Uncle", category: "Family", phone: "+92 345 5550303", address: "DHA Phase 5" },
  ];

  /* ---------------- Family updates */
  const updates = [
    { title: "Water supply off on Saturday", body: "The building will shut off water from 10 AM to 2 PM this Saturday for tank cleaning. Please fill a few buckets on Friday night.", authorId: "mem_imran", important: true, pinned: true, createdAt: ago(5) },
    { title: "Zara's painting was selected! 🎨", body: "Her landscape will be shown at the school art exhibition next week. Let's all go and support her.", authorId: "mem_sara", createdAt: ago(27) },
    { title: "New chore rota", body: "Starting this week Ali takes the recycling out and Zara waters the plants. Check Chores & Tasks for the full list.", authorId: "mem_sara", createdAt: ago(52) },
    { title: "Nani's check-up went well", body: "Blood pressure is stable. The doctor wants a follow-up in two weeks, which is already in the calendar.", authorId: "mem_imran", createdAt: ago(96) },
  ];

  /* ---------------- Recent activity */
  const activity = [
    { message: "Imran posted “Water supply off on Saturday”", collection: "updates", icon: "updates", at: ago(5) },
    { message: "Zara watered the plants", collection: "tasks", icon: "chores", at: ago(3) },
    { message: "Sara added Fresh milk to groceries", collection: "groceries", icon: "groceries", at: ago(7) },
    { message: "Imran logged Fuel · Rs 7,500", collection: "expenses", icon: "expenses", at: ago(18) },
    { message: "Eggs marked as purchased", collection: "groceries", icon: "groceries", at: ago(20) },
    { message: "Sara scheduled Cardiology follow-up for Nasreen", collection: "appointments", icon: "medicine", at: ago(30) },
  ].sort((a, b) => b.at - a.at);

  return {
    version: 1,
    meta: { createdAt: now, updatedAt: now, demo: true },
    settings: { profile: { name: "Sara Rahman", email: "sara@example.com", memberId: "mem_sara" }, familyName: "The Rahman Family" },
    members, groceries, expenses, events, tasks, reminders, documents,
    medicines, appointments, inventory, dates, contacts, updates, activity,
  };
}
