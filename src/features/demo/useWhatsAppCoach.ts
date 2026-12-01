import { doc } from 'firebase/firestore'
import { useMemo } from 'react'
import { linkWhatsAppCoach, type PromoDemo } from '../../lib/demo'
import { db } from '../../lib/firebase'
import { useDoc } from '../../lib/hooks'

// Link do WhatsApp do coach (config/demo.whatsapp, definido pelo coach). null = o coach ainda não cadastrou o número.
export function useWhatsAppCoach(texto: string) {
  const promo = useDoc<PromoDemo>(useMemo(() => doc(db, 'config', 'demo'), []))
  return linkWhatsAppCoach(promo.dados?.whatsapp, texto)
}
