import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';

import { LocalWorkbookRepository } from './core/data-access/local-workbook.repository';
import { WORKBOOK_REPOSITORY } from './core/data-access/workbook.repository';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    { provide: WORKBOOK_REPOSITORY, useClass: LocalWorkbookRepository },
  ],
};
