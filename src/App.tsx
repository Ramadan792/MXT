import { Routes, Route } from 'react-router-dom'
import CartDrawer from './components/CartDrawer'
import MusicPlayer from './components/MusicPlayer'
import SiteHeader from './components/SiteHeader'
import SiteFooter from './components/SiteFooter'
import { AuthProvider } from './lib/auth'
import { CartProvider } from './lib/cart'
import HomePage from './pages/HomePage'
import ShopPage from './pages/ShopPage'
import CatalogPage from './pages/CatalogPage'
import ContactPage from './pages/ContactPage'
import ProductPage from './pages/ProductPage'
import PolicyPage from './pages/PolicyPage'
import CheckoutPage from './pages/CheckoutPage'
import OrderPage from './pages/OrderPage'
import TrackPage from './pages/TrackPage'
import AccountPage from './pages/AccountPage'
import NotFoundPage from './pages/NotFoundPage'
import AdminPage from './pages/AdminPage'
import AdminProductsPage from './pages/AdminProductsPage'

export default function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <div className="flex min-h-screen flex-col">
          <SiteHeader />

          <div className="flex-1 pt-[4.5rem]">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/shop" element={<ShopPage />} />
              <Route path="/catalog" element={<CatalogPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/policies/:slug" element={<PolicyPage />} />
              <Route path="/product/:slug" element={<ProductPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/order/:orderNumber" element={<OrderPage />} />
              <Route path="/track" element={<TrackPage />} />
              <Route path="/account" element={<AccountPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/admin/products" element={<AdminProductsPage />} />
              {/* A mistyped path (/catalog/admin, /shopp) gets an honest 404 page
                  instead of a silent redirect home. netlify.toml answers the same
                  URLs with a 404 status, so crawlers see the same thing. */}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </div>

          <SiteFooter />
        </div>

        <CartDrawer />
        <MusicPlayer />
      </CartProvider>
    </AuthProvider>
  )
}
