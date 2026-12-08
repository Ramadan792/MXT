/**
 * Hand-written types for the Supabase schema in `supabase/migrations`.
 *
 * Keeping them in one place means the whole app shares one definition of a
 * Product / Order. When the schema changes, change the type here too.
 *
 * Money is ALWAYS an integer number of whole naira (₦15,000 is `15000`),
 * never a float and never a string.
 */

export type DropType = 'limited' | 'restockable'

export type Drop = {
  id: string
  name: string
  /** When the drop goes public. Null (or past) means it is live now. */
  opens_at: string | null
  /** Admin list only: whether an early-access code exists. Never the code. */
  has_code?: boolean
  created_at: string
}

export type OrderStatus =
  | 'awaiting_payment'
  | 'paid'
  | 'packed'
  | 'out_for_delivery'
  | 'ready_for_pickup'
  | 'delivered'
  | 'cancelled'
  | 'expired'
  | 'refunded'

export type DeliveryMethod = 'delivery' | 'pickup'

/** Bank transfer is the only way this shop takes money. */
export type PaymentMethod = 'bank_transfer'

export type Product = {
  id: string
  slug: string
  name: string
  price_ngn: number
  compare_at_price_ngn: number | null
  stock: number
  drop_name: string
  drop_type: DropType
  is_active: boolean
  images: string[]
  sort_order: number
  created_at: string
  updated_at: string
}

export type Order = {
  id: string
  order_number: string
  status: OrderStatus
  customer_name: string
  customer_phone: string
  customer_email: string | null
  delivery_method: DeliveryMethod
  delivery_state: string | null
  delivery_address: string | null
  delivery_fee_ngn: number
  subtotal_ngn: number
  total_ngn: number
  payment_method: PaymentMethod
  /** The account that placed the order; null for a guest checkout. */
  user_id: string | null
  paid_at: string | null
  reservation_expires_at: string | null
  created_at: string
  updated_at: string
}

export type OrderItem = {
  id: string
  order_id: string
  product_id: string
  quantity: number
  unit_price_ngn: number
  created_at: string
}

export type Setting = {
  key: string
  value: string
  is_public: boolean
  updated_at: string
}

export type EmailSignup = {
  email: string
  created_at: string
}

/**
 * The shape `createClient<Database>()` expects. It lets TypeScript know what
 * `supabase.from('products').select('*')` returns, so typos in column names
 * are caught at build time.
 */
export type Database = {
  public: {
    Tables: {
      products: {
        Row: Product
        Insert: {
          id?: string
          slug: string
          name: string
          price_ngn: number
          compare_at_price_ngn?: number | null
          stock?: number
          drop_type?: DropType
          drop_name?: string
          is_active?: boolean
          images?: string[]
          sort_order?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          slug?: string
          name?: string
          price_ngn?: number
          compare_at_price_ngn?: number | null
          stock?: number
          drop_type?: DropType
          drop_name?: string
          is_active?: boolean
          images?: string[]
          sort_order?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      drops: {
        Row: Drop
        Insert: {
          id?: string
          name: string
          opens_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          opens_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      orders: {
        Row: Order
        Insert: {
          id?: string
          order_number?: string
          status?: OrderStatus
          customer_name: string
          customer_phone: string
          customer_email?: string | null
          delivery_method: DeliveryMethod
          delivery_state?: string | null
          delivery_address?: string | null
          delivery_fee_ngn?: number
          subtotal_ngn?: number
          total_ngn?: number
          payment_method?: PaymentMethod
          user_id?: string | null
          paid_at?: string | null
          reservation_expires_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          order_number?: string
          status?: OrderStatus
          customer_name?: string
          customer_phone?: string
          customer_email?: string | null
          delivery_method?: DeliveryMethod
          delivery_state?: string | null
          delivery_address?: string | null
          delivery_fee_ngn?: number
          subtotal_ngn?: number
          total_ngn?: number
          payment_method?: PaymentMethod
          user_id?: string | null
          paid_at?: string | null
          reservation_expires_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      order_items: {
        Row: OrderItem
        Insert: {
          id?: string
          order_id: string
          product_id: string
          quantity: number
          unit_price_ngn: number
          created_at?: string
        }
        Update: {
          id?: string
          order_id?: string
          product_id?: string
          quantity?: number
          unit_price_ngn?: number
          created_at?: string
        }
        Relationships: []
      }
      settings: {
        Row: Setting
        Insert: {
          key: string
          value: string
          is_public?: boolean
          updated_at?: string
        }
        Update: {
          key?: string
          value?: string
          is_public?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      email_signups: {
        Row: EmailSignup
        Insert: {
          email: string
          created_at?: string
        }
        Update: {
          email?: string
          created_at?: string
        }
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: {
      drop_type: DropType
      order_status: OrderStatus
      delivery_method: DeliveryMethod
    }
    CompositeTypes: Record<string, never>
  }
}
