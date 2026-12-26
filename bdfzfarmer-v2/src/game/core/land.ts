import {
  LandTypes,
  Moistures,
  Temperatures,
  MOISTURE_RANGE,
  TEMPERATURE_RANGE,
} from './landTypes'
import { getPosMoisture, getPosTemperature } from './noise'

/** 位运算组合温度带与湿度带 */
export function combineLandType(temp: Temperatures, moisture: Moistures): LandTypes {
  if (temp === Temperatures.NONE || moisture === Moistures.NONE) return LandTypes.NONE
  return ((temp << 16) | moisture) as LandTypes
}

export function getTemperature(landType: number): Temperatures {
  return ((landType >> 16) & 0xffff) as Temperatures
}

export function getMoisture(landType: number): Moistures {
  return (landType & 0xffff) as Moistures
}

export function getLandTypeFromValues(temperature: number, moisture: number): LandTypes {
  let temp = Temperatures.NONE
  let moist = Moistures.NONE

  for (const key of Object.keys(TEMPERATURE_RANGE)) {
    const t = Number(key) as Exclude<Temperatures, Temperatures.NONE>
    const [min, max] = TEMPERATURE_RANGE[t]
    if (temperature >= min && temperature < max) {
      temp = t
      break
    }
  }
  for (const key of Object.keys(MOISTURE_RANGE)) {
    const m = Number(key) as Exclude<Moistures, Moistures.NONE>
    const [min, max] = MOISTURE_RANGE[m]
    if (moisture >= min && moisture < max) {
      moist = m
      break
    }
  }
  return combineLandType(temp, moist)
}

export function getLandTypeFromPos(seed: number, x: number, y: number): LandTypes {
  return getLandTypeFromValues(getPosTemperature(seed, x, y), getPosMoisture(seed, x, y))
}

export { LandTypes, Temperatures, Moistures } from './landTypes'
