import { createLicenseHandlers } from '../../../../lib/license';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handlers = createLicenseHandlers();
export const OPTIONS = request => handlers.preflight(request);
export const POST = request => handlers.deactivate(request);
