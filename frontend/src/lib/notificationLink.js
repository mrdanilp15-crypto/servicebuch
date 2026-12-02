// Wohin eine Mitteilung führt: Fahrzeug + passender Reiter.
// (Push-Meldungen bekommen dieselbe Adresse vom Server.)
const TAB_BY_TYPE = {
  SERVICE_DONE: 'services',
  DEFECT: 'tasks',
};

export function notificationHref(n) {
  if (!n.vehicleId && !n.vehicle) return '/notifications';
  const id = n.vehicleId || n.vehicle.id;
  // Alle übrigen Typen sind Fälligkeits-Erinnerungen (TÜV, Öl, Intervalle, Dokumente ...).
  return `/vehicles/${id}?tab=${TAB_BY_TYPE[n.type] || 'reminders'}`;
}
