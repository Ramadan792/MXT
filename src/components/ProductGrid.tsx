import type { Product } from '../types/database'
import ProductCard from './ProductCard'

export default function ProductGrid({ products }: { products: Product[] }) {
  if (products.length === 0) {
    return (
      <p className="border border-dashed border-mxt-white/15 p-8 text-center text-sm text-mxt-white/50">
        Nothing on the shelf yet. Add products in Supabase and refresh.
      </p>
    )
  }

  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
      {products.map((product) => (
        <li key={product.id}>
          <ProductCard product={product} />
        </li>
      ))}
    </ul>
  )
}
