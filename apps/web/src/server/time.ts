/** The zone whose calendar says what day it is; the server itself may run in UTC. */
export const timeZone = "Europe/Lisbon"

export const todayInLisbon = (): Temporal.PlainDate => Temporal.Now.plainDateISO(timeZone)
