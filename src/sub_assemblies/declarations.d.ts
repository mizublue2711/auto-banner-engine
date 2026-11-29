declare module '*.json' {
  const value: any;
  export default value;
}

// Augment Font to satisfy (...args: any) => any constraint so Parameters<typeof Font> works
declare module 'three/examples/jsm/loaders/FontLoader.js' {
  import { Shape } from 'three';
  export interface Font {
    readonly isFont: true;
    type: string;
    data: any;
    generateShapes(text: string, size?: number, direction?: 'ltr' | 'rtl' | 'tb'): Shape[];
  }
  export const Font: {
    new (data: any): Font;
    (data: any): Font;
    prototype: Font;
  };
}



