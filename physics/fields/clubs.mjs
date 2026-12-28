import * as vinon from './vinon.mjs'

// Stable field IDs are shared by the hangar, the flight worker and records.
export const clubs = new Map([vinon].map(field => [field.id, field]))
