// 依距離用網點淡出：物件超出範圍前就已經完全看不見，整塊關掉時畫面不會跳。
export function fade(material, near, far) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying float vFadeDist;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n\tvFadeDist = length(mvPosition.xyz);');
    shader.fragmentShader = 'varying float vFadeDist;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
\tif (1.0 - smoothstep(${near.toFixed(1)}, ${far.toFixed(1)}, vFadeDist) <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`);
  };
  material.customProgramCacheKey = () => `fade-${near}-${far}`;
  return material;
}
