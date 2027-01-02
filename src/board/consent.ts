// PageStates reads nothing before the user agreed once. The stores ask for that too, also for data that never leaves the computer.

/** Raise this when PageStates reads or keeps something new, and say so on the first screen. Then everybody is asked again. */
const ASKED = 2; // 2: the clicks in the user's own localhost tabs (0.2.0)
export const PRIVACY = 'https://github.com/ivipin7/PageState/blob/main/PRIVACY.md';
export const hasAgreed = async () => Number((await chrome.storage.local.get('agreedTo')).agreedTo ?? 0) >= ASKED;
export const agree = () => chrome.storage.local.set({ agreedTo: ASKED });
