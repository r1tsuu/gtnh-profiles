// Every built-in profile, in the order `gtnhp list` shows them.
import type { ClientProfile, Profile } from 'gtnh-profiles'
import faithfulComplementary292 from './clients/gtnh-2.9.2-faithful-complementary.ts'
import faithfulComplementary293 from './clients/gtnh-2.9.3-faithful-complementary.ts'
import rtgRelaxed292 from './servers/gtnh-2.9.2-rtg-relaxed.ts'
import rtgRelaxed293 from './servers/gtnh-2.9.3-rtg-relaxed.ts'

export const servers: Profile[] = [rtgRelaxed293, rtgRelaxed292]
export const clients: ClientProfile[] = [faithfulComplementary293, faithfulComplementary292]
