import React from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { router } from './router'
import { CartProvider } from './contexts/CartContext'
import './styles/index.css'

void import('./services/firebaseAnalytics').then(({ firebaseAnalytics }) => firebaseAnalytics).catch(() => null)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <CartProvider><RouterProvider router={router} /></CartProvider>
  </React.StrictMode>,
)
