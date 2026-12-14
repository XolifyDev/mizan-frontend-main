export function isPilotDisplay(displayId: string): boolean {
  const configured = process.env.MIZAN_UPDATE_PILOT_DISPLAY_ID;
  return Boolean(configured && configured === displayId);
}

export function canManageUpdatePilot(userId: string, displayId: string): boolean {
  const configured = process.env.MIZAN_UPDATE_PILOT_USER_ID;
  return Boolean(configured && configured === userId && isPilotDisplay(displayId));
}
