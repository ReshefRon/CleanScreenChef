// utils/greeting.js — exact copy as defined by you
export function timeGreeting(name = "Chef") {
  const h = new Date().getHours();
  if (h >= 6 && h < 11)  return `What sounds good for breakfast today, ${name}?`;
  if (h >= 11 && h < 15) return `${name}, what are you in the mood to cook for lunch?`;
  if (h >= 15 && h < 18) return `Planning dinner, ${name}? What shall we cook?`;
  if (h >= 18 && h < 22) return `${name}, let's make something delicious for dinner!`;
  return `${name}, looking for a late night snack recipe?`;
}
