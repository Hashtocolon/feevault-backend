import { createContext, useContext } from 'react';

// Provides: go(pageId), toast(msg), openForm(kind), openReview(subject),
// openDetail(bookingId), openClaim(claimId), closeModal()
export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);
