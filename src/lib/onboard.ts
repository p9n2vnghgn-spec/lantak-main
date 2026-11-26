// Onboarding flags. Stored per admin and per device: a new account, or a known account on a new
// device (fresh localStorage), both see the welcome once.
export const TOUR_EVENT = 'lantak:tour';
export const ONBOARD_EVENT = 'lantak:onboard';
export const onboardKey = (email: string) => `lantak.onboarded:${email.toLowerCase()}`;
export const GUIDE_EVENT = 'lantak:guide';
// Per-page tours: shown the first time a page is opened, unless the admin skipped all tours at the welcome.
export const tourKey = (email: string, page: string) => `lantak.tour:${email.toLowerCase()}:${page}`;
export const toursOffKey = (email: string) => `lantak.tours-off:${email.toLowerCase()}`;
