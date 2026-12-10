import { createBrowserRouter } from 'react-router-dom'
import { SiteLayout } from './components/layout/SiteLayout'
import { HomePage } from './pages/HomePage'
import { CustomPage } from './pages/CustomPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { RouteErrorPage } from './pages/RouteErrorPage'

export const router = createBrowserRouter([
  {
    path: '/billing',
    lazy: async () => {
      const { BillingRoot } = await import('./components/billing/BillingRoot')
      return { Component: BillingRoot }
    },
    children: [{ index: true, lazy: async () => { const { BillingPage } = await import('./pages/BillingPage'); return { Component: BillingPage } } }],
  },
  {
    element: <SiteLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/3dprints', lazy: async () => { const { PrintsPage } = await import('./pages/PrintsPage'); return { Component: PrintsPage } } },
      { path: '/3dprints/producto/:slug', lazy: async () => { const { ProductPage } = await import('./pages/ProductPage'); return { Component: ProductPage } } },
      { path: '/3dprints/personalizados', element: <CustomPage /> },
      {
        path: '/admin',
        lazy: async () => {
          const { AdminRootLayout } = await import('./components/admin/AdminRootLayout')
          return { Component: AdminRootLayout }
        },
        children: [
          {
            path: 'login',
            lazy: async () => {
              const { AdminLoginPage } = await import('./pages/AdminLoginPage')
              return { Component: AdminLoginPage }
            },
          },
          {
            lazy: async () => {
              const { RequireAdmin } = await import('./components/admin/RequireAdmin')
              return { Component: RequireAdmin }
            },
            children: [{
              lazy: async () => {
                const { AdminLayout } = await import('./components/admin/AdminLayout')
                return { Component: AdminLayout }
              },
              children: [
                {
                  index: true,
                  lazy: async () => {
                    const { AdminPage } = await import('./pages/AdminPage')
                    return { Component: AdminPage }
                  },
                },
                {
                  path: 'products',
                  lazy: async () => {
                    const { AdminProductsPage } = await import('./pages/AdminProductsPage')
                    return { Component: AdminProductsPage }
                  },
                },
                {
                  path: 'categories',
                  lazy: async () => {
                    const { AdminCategoriesPage } = await import('./pages/AdminCategoriesPage')
                    return { Component: AdminCategoriesPage }
                  },
                },
                {
                  path: 'products/new',
                  lazy: async () => {
                    const { AdminProductFormPage } = await import('./pages/AdminProductFormPage')
                    return { Component: AdminProductFormPage }
                  },
                },
                {
                  path: 'products/import',
                  lazy: async () => {
                    const { AdminProductImportPage } = await import('./pages/AdminProductImportPage')
                    return { Component: AdminProductImportPage }
                  },
                },
                {
                  path: 'products/:productId/edit',
                  lazy: async () => {
                    const { AdminProductFormPage } = await import('./pages/AdminProductFormPage')
                    return { Component: AdminProductFormPage }
                  },
                },
              ],
            }],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
