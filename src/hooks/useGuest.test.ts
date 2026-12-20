import { describe, it, expect } from 'vitest'
import { slugFromPath } from './useGuest'

describe('slugFromPath', () => {
  it("reads the invitation's address from the path", () => {
    expect(slugFromPath('/tiaitala')).toBe('tiaitala')
    expect(slugFromPath('/tiaitala/')).toBe('tiaitala')
    expect(slugFromPath('/Tia%20Itala')).toBe('Tia Itala')
  })

  it('the home page, files, deeper paths and very short ones are not addresses', () => {
    expect(slugFromPath('/')).toBeNull()
    expect(slugFromPath('/index.html')).toBeNull()
    expect(slugFromPath('/photos/hero-2.jpg')).toBeNull()
    expect(slugFromPath('/ab')).toBeNull()
    expect(slugFromPath('/%E0%A4%A')).toBeNull()
  })
})
