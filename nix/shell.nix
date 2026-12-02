# The development environment: the dev shell, its tools, the project scripts
# and the git hooks.
{
  pkgs,
  git-hooks,
}:
let
  pre-commit-check = git-hooks.lib.${pkgs.stdenv.hostPlatform.system}.run {
    src = ../.;
    package = pkgs.prek;
    hooks = {
      prettier = {
        enable = true;
        files = "\\.(js|json|ts)";
      };
      shellcheck.enable = true;
    };
  };

  # Checks a DOCX package against the bundled ISO 29500 Strict schemas, after
  # rewriting its Transitional namespaces.
  validate-ooxml = pkgs.writeShellApplication {
    name = "validate-ooxml";
    runtimeInputs = with pkgs; [
      git
      gnugrep
      gnused
      libxml2
      unzip
    ];
    text = ''
      root="$(git rev-parse --show-toplevel)"

      xml_cat() {
        unzip -p "$1" "$2" | \
          xmllint --format - | \
          sed 's|http://schemas.openxmlformats.org/officeDocument/2006/extended-properties|http://purl.oclc.org/ooxml/officeDocument/extendedProperties|g' | \
          sed 's|http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes|http://purl.oclc.org/ooxml/officeDocument/docPropsVTypes|g' | \
          sed 's|http://schemas.openxmlformats.org/officeDocument/2006/relationships|http://purl.oclc.org/ooxml/officeDocument/relationships|g' | \
          sed 's|http://schemas.openxmlformats.org/wordprocessingml/2006/main|http://purl.oclc.org/ooxml/wordprocessingml/main|g' | \
          sed 's|http://schemas.openxmlformats.org/drawingml/2006/main|http://purl.oclc.org/ooxml/drawingml/main|g' | \
          sed 's|http://schemas.openxmlformats.org/drawingml/2006/picture|http://purl.oclc.org/ooxml/drawingml/picture|g' | \
          sed 's|http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing|http://purl.oclc.org/ooxml/drawingml/wordprocessingDrawing|g' | \
          strict_markup
      }

      # Transitional markup written differently in Strict: crop values are thousandths of a percent in Transitional
      # documents (like Word writes them) but percentages in Strict, and doNotUseHTMLParagraphAutoSpacing is Transitional only
      strict_markup() {
        sed -E \
          -e ':pad' -e 's/(<a:srcRect[^>]* [ltrb]=")(-?)([0-9]{1,3})"/\1\2000\3"/' -e 't pad' \
          -e ':pct' -e 's/(<a:srcRect[^>]* [ltrb]=")(-?[0-9]+)([0-9]{3})"/\1\2.\3%"/' -e 't pct' \
          -e 's/<w:doNotUseHTMLParagraphAutoSpacing *\/>//g'
      }

      xml_validation() {
        echo -n "$2:"
        xml_cat "$1" "$2" | xmllint --schema "$3" --noout - || {
          xml_cat "$1" "$2" | cat -n
          exit 1
        }
      }

      xml_validation "$1" "\\[Content_Types\\].xml" "$root/schema/ooxml/opc-contentTypes.xsd"
      xml_validation "$1" docProps/core.xml "$root/schema/ooxml/opc-coreProperties.xsd"
      xml_validation "$1" docProps/app.xml "$root/schema/ooxml/shared-documentPropertiesExtended.xsd"
      xml_validation "$1" _rels/.rels "$root/schema/ooxml/opc-relationships.xsd"

      wml_files=(
        word/document.xml
        word/styles.xml
        word/settings.xml
        word/fontTable.xml
      )
      mapfile -t -O "''${#wml_files[@]}" wml_files < <(
        unzip -Z1 "$1" | grep -E '^word/(header|firstHeader|evenHeader|footer|firstFooter|evenFooter|numbering|footnotes|endnotes|comments)([0-9]+)?\.xml$' || true
      )
      for i in "''${wml_files[@]}"; do
        xml_validation "$1" "$i" "$root/schema/ooxml/wml.xsd"
      done

      rel_files=(
        word/_rels/document.xml.rels
      )
      mapfile -t -O "''${#rel_files[@]}" rel_files < <(
        unzip -Z1 "$1" | grep -E '^word/_rels/(header|firstHeader|evenHeader|footer|firstFooter|evenFooter|numbering|footnotes|endnotes|comments)([0-9]+)?\.xml\.rels$' || true
      )
      for i in "''${rel_files[@]}"; do
        xml_validation "$1" "$i" "$root/schema/ooxml/opc-relationships.xsd"
      done
    '';
  };

  # Renders a demo of demo/examples to demo/outputs, as DOCX and RTF.
  run-demo = pkgs.writeShellApplication {
    name = "run-demo";
    runtimeInputs = with pkgs; [
      git
      nodejs
      validate-ooxml
    ];
    text = ''
      root="$(git rev-parse --show-toplevel)"

      mkdir -p "$root/demo/outputs/"

      echo "$1:"
      "$root/node_modules/.bin/tsx" "$root/demo/cli.ts" --validate "$1" "$root/demo/outputs/$1.docx"
      "$root/node_modules/.bin/tsx" "$root/demo/cli.ts" --validate "$1" "$root/demo/outputs/$1.rtf"
      validate-ooxml "$root/demo/outputs/$1.docx"
    '';
  };

  # Renders every demo of demo/examples.
  run-demos = pkgs.writeShellApplication {
    name = "run-demos";
    runtimeInputs = with pkgs; [
      git
      run-demo
    ];
    text = ''
      root="$(git rev-parse --show-toplevel)"

      for i in "$root/demo/examples/"*.ts; do
        run-demo "$(basename "$i" .ts)"
        echo
      done
    '';
  };

  # Prints a part of a DOCX package, word/document.xml by default.
  cat-ooxml = pkgs.writeShellApplication {
    name = "cat-ooxml";
    runtimeInputs = with pkgs; [
      libxml2
      unzip
    ];
    text = ''
      unzip -p "$1" "''${2:-word/document.xml}" | xmllint --format -
    '';
  };

  # Checks, builds and tests the package, then tags and pushes a release.
  release-preflight = pkgs.writeShellApplication {
    name = "release-preflight";
    runtimeInputs = with pkgs; [
      gh
      git
      jq
      nodejs
      yarn-berry
    ];
    text = ''
      cd "$(git rev-parse --show-toplevel)"

      # check that gh cli is authenticated
      if ! gh auth status -a >/dev/null 2>&1; then
        echo "Error: run 'gh auth login -h github.com -p ssh --skip-ssh-key -w' first"
        exit 1
      fi

      # check that repo is up-to-date
      if [[ -n "$(git status --porcelain)" ]]; then
        echo "Error: uncommitted changes detected"
        git status
        exit 1
      fi

      # check that we are on the main branch
      if [[ ! "$(git branch --show-current)" == "main" ]]; then
        echo "Error: not on main branch, currently on $(git branch --show-current)"
        exit 1
      fi

      # check that package can be built and passes the test suite
      (cd ./jsx-runtime && yarn install --immutable && yarn build)
      yarn install --immutable && yarn build && yarn test

      # bump package version
      yarn version "''${1:-patch}"
      tag="v$(jq -r '.version' package.json)"
      git add package.json && git commit -m "release $tag"

      # tag version & push to main and tag
      git tag "$tag" HEAD && git push && git push origin "$tag"

      # create draft release
      gh release create "$tag" --draft --generate-notes
    '';
  };
in
pkgs.mkShell {
  packages =
    (with pkgs; [
      curl
      gh
      gitFull
      jq
      libxml2
      nodejs
      prettier
      xmlformat
      yarn-berry
    ])
    ++ [
      cat-ooxml
      release-preflight
      run-demo
      run-demos
      validate-ooxml
    ]
    ++ pre-commit-check.enabledPackages;

  # The project's node_modules binaries (tsx, tsc, vitest) on PATH, as devenv did.
  shellHook = ''
    ${pre-commit-check.shellHook}
    export PATH="$PWD/node_modules/.bin:$PATH"
    git --version
  '';
}
