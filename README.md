<p align="center"><img src="assets/icons/icon-192.png" width="96" height="96" alt=""></p>

<h1 align="center">MinifyLab</h1>

<p align="center">Make JavaScript, CSS and HTML smaller in your browser. Nothing is uploaded.</p>

<p align="center">
  <a href="https://xitas.github.io/minifylab/"><strong>Open MinifyLab</strong></a>
</p>

<img src="media/hero-dark.png" alt="The dark theme: a piece of JavaScript on the left, the minified code on the right, and above them how much smaller it is, also with gzip.">

Paste code or open files, and the smaller code is there right away, to copy or to download. You see how many bytes it saves, also after gzip, which most servers use. If the code has a mistake, you get its line.

## The three levels

| | Spaces | Safe | Smallest |
| --- | --- | --- | --- |
| **JavaScript** | Removes comments and spaces | Also shortens names inside functions and simplifies the code. Names at the top of a file stay | Also shortens or removes names at the top of a file |
| **CSS** | Removes comments and spaces | Also writes values in a shorter way, and removes empty and repeated parts | Also puts rules together. Values for older browsers may go |
| **HTML** | Removes comments, shortens runs of spaces, and does the same in scripts and styles | Also uses Safe for the code in scripts and styles | Also shortens attributes, and leaves out tags that browsers add themselves |

You can also remove console messages, keep license comments and make a source map.

### What "Safe" means

With Safe, other files can still use the functions and variables at the top of a JavaScript file, and fallback values for older browsers stay in the CSS. After each run, the result is read again. If it can't be read, you get no result. For HTML, the page is also compared with your original.

That doesn't prove that the code does the same. These are known differences:

- An error that your code would throw can be gone, for example when it uses a variable too early.
- A conversion such as `+value` can be gone if nothing uses its result.
- Code that reads its own source text, with `toString()`, gets the shorter text.

**So test your site after minifying, and keep your original files.** With Smallest this matters even more, above all when several files use each other's names.

## Several files

<img src="media/hero-light.png" alt="The light theme with four files of a small shop: the list with the savings of each file on the left, the minified code of one of them in the middle, and the options on the right.">

Open several files, or drop a whole folder. Each file shows what it saves. **Download all (.zip)** gives them back in the same folders with the same names, so you can put them in place of the old ones.

Files that can't be made smaller stay as they are, and so do files with a mistake and those that are minified already. Each says why.

## Privacy

- Your code stays on your device. The page has a policy that forbids it to send anything, and that holds for its background work too.
- Only the options and the theme are saved in your browser, never your code.

## Offline

After the first visit, MinifyLab works without a network. You can install it from the menu of browsers that offer this. When there is a new version, you are told, and it waits until you choose **Reload**.

## Limits

- Sass, Less, TypeScript and JSX don't work. Turn them into CSS or JavaScript first.
- Up to 500 files, 10 MB each, 50 MB in all.
- Files must be in UTF-8.
- Each file is made smaller on its own. MinifyLab doesn't put files together.
- It needs a current browser. It is tested with the engines of Chrome, Firefox and Safari, but not on real phones.

## License

Free for personal and other non-commercial use, under the [PolyForm Noncommercial License 1.0.0](LICENSE). To ask about commercial use, open an issue.

The work is done by [Terser](https://github.com/terser/terser), [cssnano](https://github.com/cssnano/cssnano), [html-minifier-terser](https://github.com/terser/html-minifier-terser) and [parse5](https://github.com/inikulin/parse5). They have [their own licenses](assets/vendor/LICENSES.txt).

## More

[What changed](CHANGELOG.md) · [For developers](docs/development.md)
