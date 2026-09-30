import '@testing-library/jest-dom'
jest.mock('../lib/google-photo-config', () => ({ googlePhotosEnabled: false, loadGooglePlaces: jest.fn().mockResolvedValue(undefined) }))
