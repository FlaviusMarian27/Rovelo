// Tipurile de locuri din backend (PoiKind.java) grupate pentru filtrele din Explore,
// și iconița fiecărui tip (în locul pozei, pe Place story, Saved, Explore).
// Numele tipurilor se traduc cu kinds.<kind>, ale grupurilor cu explore.groups.<group>.
import {
  Award,
  Binoculars,
  Building2,
  Castle,
  Church,
  Coffee,
  Drama,
  Droplets,
  Flame,
  Flower2,
  Frame,
  Landmark,
  MapPin,
  Paintbrush,
  Palette,
  Scroll,
  ShoppingBasket,
  Star,
  Trees,
  UtensilsCrossed,
  Wine,
  type LucideIcon,
} from 'lucide-react-native';

const KIND_ICONS: Record<string, LucideIcon> = {
  cafe: Coffee,
  museum: Landmark,
  gallery: Frame,
  park: Trees,
  garden: Flower2,
  church: Church,
  castle: Castle,
  theatre: Drama,
  monument: Award,
  memorial: Flame,
  artwork: Paintbrush,
  attraction: Star,
  historic: Scroll,
  restaurant: UtensilsCrossed,
  bar: Wine,
  market: ShoppingBasket,
  viewpoint: Binoculars,
  square: Building2,
  fountain: Droplets,
};

/** Iconița unui tip de loc; locurile fără tip (cele scrise de noi) primesc un pin. */
export const kindIcon = (kind?: string): LucideIcon => (kind && KIND_ICONS[kind]) || MapPin;

export type PlaceGroup = 'culture' | 'faith' | 'history' | 'nature' | 'food' | 'city';

export const PLACE_GROUPS: { id: PlaceGroup; icon: LucideIcon; kinds: string[] }[] = [
  {
    id: 'history',
    icon: Landmark,
    kinds: ['castle', 'monument', 'memorial', 'historic', 'attraction'],
  },
  { id: 'culture', icon: Palette, kinds: ['museum', 'gallery', 'theatre', 'artwork'] },
  { id: 'faith', icon: Church, kinds: ['church'] },
  { id: 'nature', icon: Trees, kinds: ['park', 'garden', 'viewpoint'] },
  { id: 'food', icon: UtensilsCrossed, kinds: ['cafe', 'restaurant', 'bar', 'market'] },
  { id: 'city', icon: Building2, kinds: ['square', 'fountain'] },
];
