import base from './playwright.config';
const { webServer: _w, ...rest } = base as any;
export default { ...rest, use: { ...rest.use, baseURL: 'http://localhost:3241' }, timeout: 60000 };
