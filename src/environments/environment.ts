export const environment = {
  apiBase: 'http://localhost:6536/api/v1',
  // Fallback until the API returns the .env flags. The server values replace these after load.
  academyValidation: {
    scan: false,
    format: false,
    captions: false,
    accessibility: false,
  },
};
