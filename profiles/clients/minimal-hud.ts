// A minimal InGame Info XML HUD for GTNH: year, day, time and day or night; position and GregTech ore chunks;
// humidity; Thaumcraft warp; and frame rate, each coloured by its value.
import {
  add,
  and,
  div,
  equal,
  icon,
  layout,
  line,
  lines,
  modi,
  op,
  or,
  round,
  sub,
  v,
  type Value,
  when,
} from '../ingameinfo.ts'

/** Whether a chunk coordinate's remainder by three, negative for negative chunks, is one of `remainders`. */
const veinAxis = (axis: 'chunkx' | 'chunkz', remainders: number[]) =>
  or(...remainders.map((remainder) => equal(modi(v(axis), 3), remainder)))

/** GregTech's ore veins sit in every third chunk, at a place that differs between its new and old generators. */
const oreChunk = or(
  and(equal(v('gtnewore'), 'true'), veinAxis('chunkx', [-2, 1]), veinAxis('chunkz', [-2, 1])),
  and(equal(v('gtnewore'), 'false'), veinAxis('chunkx', [-1, 1]), veinAxis('chunkz', [-1, 1])),
)

const dayOfYear = modi(v('day'), 365)
const year: Value = add(round(div(sub(v('day'), dayOfYear), 365)), 1)

export const hud = layout(
  lines(
    'topleft',
    line(
      icon('minecraft:clock'),
      ' {gray}Year {aqua}',
      year,
      ' {gray}Day {aqua}',
      add(dayOfYear, 1),
      ' {white}{mctime24} ',
      when(v('daytime'), '{yellow}Day', '{blue}Night'),
    ),
    line(
      icon('minecraft:compass'),
      ' {white}{xi} {gray}/ {white}{yfeeti} {gray}/ {white}{zi}',
      when(oreChunk, ' {green}Ore chunk'),
    ),
    line(icon('minecraft:sapling', 4), ' {aqua}{humidity}{gray}% humidity'),
    // Green while there is none, then lighter warp events up to the worst.
    line(
      icon('Thaumcraft:ItemThaumonomicon'),
      ' {gray}Warp ',
      op(v('tcwarptotal'), 'ge', [
        [50, '{red}'],
        [25, '{gold}'],
        [10, '{yellow}'],
        [1, '{lightpurple}'],
        [0, '{green}'],
      ]),
      v('tcwarptotal'),
    ),
    line(
      icon('minecraft:redstone_torch'),
      ' ',
      op(v('fps'), 'ge', [
        [60, '{green}'],
        [45, '{yellow}'],
        [30, '{gold}'],
        [15, '{red}'],
        [0, '{darkred}'],
      ]),
      v('fps'),
      '{gray} FPS',
    ),
  ),
)
