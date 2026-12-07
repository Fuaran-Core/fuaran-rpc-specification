#Requires -Version 7.0
<#
.SYNOPSIS
    The gate for the Fuaran.RPC specification and its conformance corpus.

.DESCRIPTION
    Four checks, in order, each answering a question the others cannot:

      1. The emitter reproduces the corpus. tools/emit.mjs turns the vector models into bytes and
         compares them, and the manifest, with what is committed. It also runs every vector through
         the reference codecs: a canonical vector must decode and encode back to itself, a tolerated
         spelling must read as the value it names, and a refused document must be refused with the
         code and at the path the vector states. This is the text checking that it still determines
         the bytes.

      2. The manifest describes the tree. tools/check-manifest.mjs reads the manifest, the corpus
         and the specification, and nothing of the emitter: every enumerated file is present, every
         present file is enumerated, every digest matches its file, every canonical file is canonical
         text, every binary document that round-trips has its paired text beside it, and every vector
         is cited by the clause it names. The emitter cannot see a fixture the manifest forgot; this
         can.

      3. The publication sweep finds nothing. tools/check-publication.mjs reads every file the
         repository tracks or is about to track, and every commit message reachable from HEAD.

      4. Every check can go red. A gate is exactly the kind of code that passes by doing nothing, so
         each check is run against a deliberately changed copy of the tree and required to fail. The
         copy lives in a temporary directory; the real tree is never modified.

    Everything runs on Node's standard library. There is no build step, no package manager and nothing
    to install beyond PowerShell 7 and Node. A missing Node fails the gate; no check is skipped for it.

.PARAMETER SkipEmitter
    Skip check 1.
.PARAMETER SkipManifest
    Skip check 2.
.PARAMETER SkipPublication
    Skip check 3.
.PARAMETER SkipSelfTest
    Skip check 4.
#>
[CmdletBinding()]
param(
    [switch] $SkipEmitter,
    [switch] $SkipManifest,
    [switch] $SkipPublication,
    [switch] $SkipSelfTest
)

$ErrorActionPreference = "Stop"
$global:LASTEXITCODE = 0
$root = $PSScriptRoot

$node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $node) {
    Write-Host "FAILED: Node is not on PATH. The gate needs it and skips nothing without it." -ForegroundColor Red
    exit 1
}

function Invoke-Tool {
    # Runs one of the tools under a tree and returns its exit code; its output goes to the host.
    param([string] $Tree, [string] $Tool)
    $global:LASTEXITCODE = 0
    & $node.Source (Join-Path $Tree "tools" $Tool) | Out-Host
    return $LASTEXITCODE
}

function Invoke-Stage {
    param([string] $Name, [string] $Tool)
    Write-Host "== $Name" -ForegroundColor Cyan
    $code = Invoke-Tool -Tree $root -Tool $Tool
    if ($code -ne 0) {
        Write-Host "FAILED: $Name (exit $code)" -ForegroundColor Red
        exit $code
    }
}

# A stage that is skipped says so, so that a transcript never reads as though it ran.
$skipped = @()
if ($SkipEmitter) { $skipped += "1 (emitter)" } else { Invoke-Stage "1. the emitter reproduces the corpus" "emit.mjs" }
if ($SkipManifest) { $skipped += "2 (manifest)" } else { Invoke-Stage "2. the manifest describes the tree" "check-manifest.mjs" }
if ($SkipPublication) { $skipped += "3 (publication)" } else { Invoke-Stage "3. the publication sweep" "check-publication.mjs" }
if ($SkipSelfTest) { $skipped += "4 (self-test)" }

if (-not $SkipSelfTest) {
    Write-Host "== 4. every check can go red" -ForegroundColor Cyan
    $scratch = Join-Path ([System.IO.Path]::GetTempPath()) ("fuaran-rpc-gate-" + [System.Guid]::NewGuid().ToString("N"))
    $failed = @()

    function New-Copy {
        # A fresh copy of the three directories the checks read. Nothing else is copied, so the copy is
        # no repository and the sweep reads it by walking it.
        if (Test-Path $scratch) { Remove-Item -Recurse -Force $scratch }
        New-Item -ItemType Directory -Path $scratch | Out-Null
        foreach ($dir in "corpus", "spec", "tools") {
            # -Force, so that corpus/.gitattributes is copied where a leading dot hides a file.
            Copy-Item -Recurse -Force -Path (Join-Path $root $dir) -Destination (Join-Path $scratch $dir)
        }
    }

    function Test-Red {
        # Changes a fresh copy and requires the named tool to fail on it. `Marker`, when given, must
        # appear in the tool's output: the tool must fail for the change it was handed.
        param([string] $Name, [string] $Tool, [scriptblock] $Change, [string] $Marker)
        New-Copy
        & $Change
        $global:LASTEXITCODE = 0
        $output = & $node.Source (Join-Path $scratch "tools" $Tool) 2>&1 | Out-String
        $code = $LASTEXITCODE
        if ($code -eq 0) {
            $script:failed += "$Name`: $Tool stayed green"
            Write-Host "  NOT RED  $Name" -ForegroundColor Red
        }
        elseif ($Marker -and ($output -notmatch [regex]::Escape($Marker))) {
            $script:failed += "$Name`: $Tool failed without saying '$Marker'"
            Write-Host "  WRONG RED  $Name" -ForegroundColor Red
        }
        else {
            Write-Host "  red, as it must be: $Name"
        }
    }

    $in = { param([string] $Relative) Join-Path $scratch $Relative }
    $rewrite = {
        param([string] $Relative, [string] $From, [string] $To)
        $path = & $in $Relative
        $text = [System.IO.File]::ReadAllText($path)
        if (-not $text.Contains($From)) { throw "self-test: '$From' is not in $Relative" }
        [System.IO.File]::WriteAllText($path, $text.Replace($From, $To))
    }

    try {
        # The control: an unchanged copy is green under all three, so a red below is the change's doing.
        New-Copy
        foreach ($tool in "emit.mjs", "check-manifest.mjs", "check-publication.mjs") {
            $global:LASTEXITCODE = 0
            & $node.Source (Join-Path $scratch "tools" $tool) | Out-Null
            if ($LASTEXITCODE -ne 0) { $failed += "control: $tool is red on an unchanged copy" }
        }

        Test-Red "a fixture's bytes change (emitter)" "emit.mjs" -Marker "DIFFERS" -Change {
            [System.IO.File]::AppendAllText((& $in "corpus/request/get.json"), " ")
        }
        Test-Red "a fixture's bytes change (manifest)" "check-manifest.mjs" -Marker "digest" -Change {
            [System.IO.File]::AppendAllText((& $in "corpus/request/get.json"), " ")
        }
        Test-Red "a fixture is deleted" "check-manifest.mjs" -Marker "is missing" -Change {
            Remove-Item (& $in "corpus/error/declined.json")
        }
        Test-Red "a file the manifest does not list" "check-manifest.mjs" -Marker "not in the manifest" -Change {
            [System.IO.File]::WriteAllText((& $in "corpus/request/stray.json"), "{}")
        }
        Test-Red "a clause stops citing its vector" "check-manifest.mjs" -Marker "does not cite it" -Change {
            & $rewrite "spec/fuaran-rpc.md" '`reply/count`, ' ''
        }
        Test-Red "the text cites a vector that does not exist" "check-manifest.mjs" -Marker "does not list" -Change {
            & $rewrite "spec/fuaran-rpc.md" '`reply/count`, ' '`reply/count`, `reply/no-such-vector`, '
        }
        Test-Red "a vector expects a code outside Appendix A" "check-manifest.mjs" -Marker "no code of Appendix A" -Change {
            & $rewrite "corpus/manifest.json" '"code": "UnknownTag"' '"code": "UnknownCase"'
        }
        Test-Red "a canonical file is not canonical text" "check-manifest.mjs" -Marker "not canonical text" -Change {
            & $rewrite "corpus/request/find-all-arguments.json" '{"after":"i-9",' '{ "after":"i-9",'
        }
        Test-Red "a vector expects another refusal than the text gives" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/vectors.mjs" '"UnknownTag", ["status"]' '"WrongKind", ["status"]'
        }
        Test-Red "a tolerated spelling stops reading as its value" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/vectors.mjs" '"filter":{"$type":"All"},"limit":20}' '"filter":{"$type":"All"},"limit":21}'
        }
        Test-Red "the canonical writer's member order changes" "emit.mjs" -Marker "DIFFERS" -Change {
            & $rewrite "tools/canonical.mjs" '.sort(ordinal)' '.sort(ordinal).reverse()'
        }
        # The binary family (section 10): its fixtures are bytes, and each one that round-trips is a pair.
        $appendByte = {
            param([string] $Relative)
            $path = & $in $Relative
            [System.IO.File]::WriteAllBytes($path, [byte[]] ([System.IO.File]::ReadAllBytes($path) + 0))
        }
        Test-Red "a binary fixture's bytes change (emitter)" "emit.mjs" -Marker "DIFFERS" -Change {
            & $appendByte "corpus/binary/arguments-get.cbor"
        }
        Test-Red "a binary fixture's bytes change (manifest)" "check-manifest.mjs" -Marker "digest" -Change {
            & $appendByte "corpus/binary/arguments-get.cbor"
        }
        Test-Red "a binary fixture's paired text changes" "check-manifest.mjs" -Marker "digest" -Change {
            [System.IO.File]::AppendAllText((& $in "corpus/binary/arguments-get.json"), " ")
        }
        Test-Red "a binary fixture's paired text is deleted" "check-manifest.mjs" -Marker "is missing" -Change {
            Remove-Item (& $in "corpus/binary/result-count.json")
        }
        Test-Red "a binary file the manifest does not list" "check-manifest.mjs" -Marker "not in the manifest" -Change {
            [System.IO.File]::WriteAllBytes((& $in "corpus/binary/stray.cbor"), [byte[]] (0xa0))
        }
        Test-Red "a checkout may rewrite a binary fixture" "check-manifest.mjs" -Marker "does not mark" -Change {
            [System.IO.File]::WriteAllText((& $in "corpus/.gitattributes"), "*.cbor text`n")
        }
        Test-Red "the binary writer's map order changes" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/cbor.mjs" '.sort((a, b) => Buffer.compare(a[0], b[0]))' '.sort((a, b) => Buffer.compare(b[0], a[0]))'
        }
        Test-Red "the binary reader stops refusing a second spelling" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/cbor.mjs" 'if (v < floor) invalid("a head that is not in its shortest form");' ''
        }
        Test-Red "a binary vector expects another refusal than the text gives" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/vectors.mjs" '"OutOfRange", ["big"]' '"WrongKind", ["big"]'
        }
        Test-Red "the encoding table expects another answer than the rule gives" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/vectors.mjs" '{ contentType: "application/cbor", serves: false, status: 415 }' '{ contentType: "application/cbor", serves: false, status: 406 }'
        }
        # The batch, stream and job families (sections 11 to 13): a stream is frames, the rest are texts.
        Test-Red "a stream fixture's bytes change (emitter)" "emit.mjs" -Marker "DIFFERS" -Change {
            & $appendByte "corpus/stream/items.seq"
        }
        Test-Red "a frame is not canonical text" "check-manifest.mjs" -Marker "not canonical text" -Change {
            & $rewrite "corpus/stream/items.seq" '{"$type":"end","id":2}' '{"$type":"end", "id":2}'
        }
        Test-Red "a checkout may rewrite a stream fixture" "check-manifest.mjs" -Marker "*.seq" -Change {
            [System.IO.File]::WriteAllText((& $in "corpus/.gitattributes"), "*.cbor -text`n")
        }
        Test-Red "a batch reply vector does not name the calls it answers" "check-manifest.mjs" -Marker "'methods'" -Change {
            & $rewrite "corpus/manifest.json" '"document": "replies",' '"document": "batch",'
        }
        Test-Red "the batch bound moves" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/profiles.mjs" 'MAX_CALLS = 32' 'MAX_CALLS = 33'
        }
        Test-Red "the call table expects another answer than the rule gives" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/vectors.mjs" '{ requested: 1, served: [2] }' '{ requested: 1, served: [1, 2] }'
        }
        Test-Red "the frame reader stops checking a frame's id" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/profiles.mjs" 'if (id !== k) refuse(' 'if (false) refuse('
        }
        Test-Red "the job reader stops bounding progress" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/profiles.mjs" '(p.value >= 0 && p.value <= 1)' '(p.value >= 0)'
        }
        # The points 0.4.0 closed: the method members, refused contracts, the empty reply, a path index, field lines.
        Test-Red "a method member written at its default stops being left out" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/wire.mjs" '  alone: (v) => v === false,' ''
        }
        Test-Red "the contract check stops refusing alone beyond a call" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/wire.mjs" 'faults.add("alone beyond a call")' '0'
        }
        Test-Red "a refused contract carries a code and a path" "check-manifest.mjs" -Marker "carries no 'expected'" -Change {
            & $rewrite "corpus/manifest.json" '"id": "contract/reject-no-contract",' ('"id": "contract/reject-no-contract", "expected": {"code": "InvalidJson", "path": []},')
        }
        Test-Red "the reply of a method that declares nothing is not empty" "check-manifest.mjs" -Marker "not an empty file" -Change {
            [System.IO.File]::AppendAllText((& $in "corpus/reply/put.json"), "null")
        }
        Test-Red "a negative path index is refused at the member" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/vectors.mjs" '"OutOfRange", ["errors", 0, "path", 1]' '"OutOfRange", ["errors", 0, "path"]'
        }
        Test-Red "the field-line table reads other white space as HTTP's" "emit.mjs" -Marker "REFERENCE" -Change {
            & $rewrite "tools/vectors.mjs" '{ line: "Fuaran-Rpc-Schema: 2 " }' '{ line: "Fuaran-Rpc-Schema: 2 ", version: 2 }'
        }
        Test-Red "a file names something private" "check-publication.mjs" -Marker "PUBLIC" -Change {
            # Assembled here so that this script does not itself hold what the sweep refuses.
            $word = "cook" + "book"
            [System.IO.File]::WriteAllText((& $in "spec/note.md"), "See the $word for more.`n")
        }
    }
    finally {
        if (Test-Path $scratch) { Remove-Item -Recurse -Force $scratch }
    }

    if ($failed.Count -gt 0) {
        $failed | ForEach-Object { Write-Host "FAILED: $_" -ForegroundColor Red }
        exit 1
    }
}

if ($skipped.Count -gt 0) {
    Write-Host ("PASSED, with checks skipped: " + ($skipped -join ", ")) -ForegroundColor Yellow
}
else {
    Write-Host "PASSED" -ForegroundColor Green
}
exit 0
