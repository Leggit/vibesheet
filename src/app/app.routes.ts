import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./features/workbook-page/workbook-page').then((module) => module.WorkbookPage),
  },
  { path: '**', redirectTo: '' },
];
