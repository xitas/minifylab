// PostCSS with cssnano's default preset. cssnano itself only adds the search for
// settings files, which needs Node.
import postcss from 'postcss';
import preset from 'cssnano/presets/default';

export { postcss, preset };
