'use strict';

// Pages in which spaces, comments and odd markup matter. Comparing them before
// and after is the job of the tests.
const CASES = {
  'a whole page': `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>A   page</title>
    <!-- plain comment -->
    <link rel="stylesheet" href="site.css" type="text/css">
    <style>
      .a { color : #FF0000 }
    </style>
  </head>
  <body class="  one   two ">
    <h1>Hello   <em>you</em></h1>
    <p>One</p>
    <p>Two <b>bold</b> <i>italic</i>
       and more</p>
    <ul>
      <li>1</li>
      <li>2</li>
    </ul>
    <script>
      // A comment
      var shared = 1;
      function add(first, second) { return first + second; }
    </script>
  </body>
</html>
`,
  'spaces between elements in a line': '<p> <a href="#">one</a> <a href="#">two</a>\n\n<button>three</button> <span> four </span> <img src="x.png" alt=""> five </p>',
  'pre and textarea': '<div>\n<pre>\n  two\n\n    lines   <b>  bold  </b>\n</pre>\n<textarea>\n  as   it is\n\n</textarea>\n<pre>\n\nblank first</pre>   <p>x   y</p></div>',
  'comments in a textarea': '<div>   <textarea> <!-- a  text --> </textarea>   <title> <!-- too --> </title>   </div>',
  'spaces that styles show': '<style>.code { white-space: pre-wrap } #out{white-space:pre}</style>\n<div class="code">a   b\n  c</div>   <p id="out">a   b</p><p style="white-space: pre">a   b</p><p>a   b</p>',
  'tables and forms': '<table>\n <tr>\n <td> 1 </td>\n <td>2</td>\n </tr>\n</table>\n<form>\n<input type="text" disabled="disabled" value="">\n<select>\n<option selected="selected"> one\n<option> two\n</select>\n</form>',
  'missing end tags': '<ul>\n<li>one\n<li>two   <b>bold\n</ul>\n<p>one\n<p>two\n<div>three</div>',
  'wrong nesting': '<p>one   <b>two <i>three</b> four</i>   <div>five</div></p>\n<a href=x>one <a href=y>two</a></a>',
  'characters by name': '<p title="a &quot;b&quot; &amp;amp; &lt;">&lt;b&gt;   &amp;lt; &copy; &nbsp;  &nbsp; &notit;</p>',
  'quotes in attributes': `<p title='say "hi"' data-a="it's" data-b="a=b" data-c="a/" data-d=" x  y "></p>\n<a href="a/">x</a>`,
  'svg and math': '<svg viewBox="0 0 10 10">\n  <linearGradient id="a"/>\n  <text> a   b </text>\n  <path d="M0 0"/>\n</svg>\n<math> <mi>x</mi> </math>',
  'template and slots': '<template>\n  <tr>\n <td> x </td></tr>\n</template>\n<my-element>   <span slot="a">a</span>   </my-element>',
  'noscript': '<p>a</p>\n<noscript>  <p>No   scripts</p> <!-- x --> </noscript>\n<p>b</p>',
  'scripts that are data': '<script type="application/json">  { "a" : 1 }  </script>\n<script type="text/template"><p>  x   </p></script>\n<script type="importmap">{ "imports" : { } }</script>',
  'scripts of all kinds': '<script>const shared = 1;  function used( value ) { return value }</script>\n<script type="module">import { a } from "./a.js";  const own = a + 1;  window.b = own;</script>\n<button onclick=" go( 1 ) ; ">x</button>',
  'comments for others': '<!--[if IE]><p>old   browser</p><![endif]--><!--# include file="x" --><!--! License --><!-- gone -->\n<p>x</p>',
  'vue and alpine': '<div :class="{ a: b }" @click="go( )" x-data="{ open: false }" #default>  <p v-if="a < b">x</p>  </div>',
  'broken comment ends': '<!-- a --!> <p>x   y</p><!--> <b>z</b> -->',
  'letters of every kind': '<p>ä   漢字   😀  &#x1F600;\u00A0\u00A0\u2003x</p>',
};

module.exports = { CASES };
