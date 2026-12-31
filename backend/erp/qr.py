"""
Self-contained ISO/IEC 18004 QR Code SVG generator (Byte mode, Versions 1-6, ECC Level L).
Produces clean, scannable QR SVG strings with zero external dependencies.
"""
from xml.sax.saxutils import escape

# Version capacity (Byte mode, ECC Level L) and RS block specs:
# (total_codewords, data_codewords, ec_codewords_per_block, num_blocks)
_VERSION_SPECS = {
    1: (26, 19, 7, 1),
    2: (44, 34, 10, 1),
    3: (70, 55, 15, 1),
    4: (100, 80, 20, 1),
    5: (134, 108, 26, 1),
    6: (172, 136, 18, 2),
}

_ALIGNMENT_POSITIONS = {
    1: [],
    2: [6, 18],
    3: [6, 22],
    4: [6, 26],
    5: [6, 30],
    6: [6, 34],
}

# GF(256) with primitive polynomial 0x11D
_EXP = [0] * 512
_LOG = [0] * 256
_x = 1
for _i in range(255):
    _EXP[_i] = _x
    _LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    _EXP[_i] = _EXP[_i - 255]


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _EXP[_LOG[a] + _LOG[b]]


def _rs_generator(degree: int) -> list[int]:
    poly = [1]
    for i in range(degree):
        next_poly = [0] * (len(poly) + 1)
        factor = _EXP[i]
        for j, coef in enumerate(poly):
            next_poly[j] ^= coef
            next_poly[j + 1] ^= _gf_mul(coef, factor)
        poly = next_poly
    return poly


def _rs_remainder(data: list[int], ec_len: int) -> list[int]:
    gen = _rs_generator(ec_len)
    res = list(data) + [0] * ec_len
    for i in range(len(data)):
        coef = res[i]
        if coef != 0:
            for j in range(len(gen)):
                res[i + j] ^= _gf_mul(gen[j], coef)
    return res[len(data):]


def _encode_data(payload_bytes: bytes) -> tuple[int, list[int]]:
    length = len(payload_bytes)
    version = None
    for v, (_, data_cap, _, _) in _VERSION_SPECS.items():
        # Byte mode header: 4 bits mode (0100) + 8 bits length = 12 bits
        needed_bytes = (12 + length * 8 + 7) // 8
        if needed_bytes <= data_cap:
            version = v
            break
    if version is None:
        raise ValueError('Payload too long for QR Version 1-6.')

    total_cw, data_cap, ec_per_blk, num_blocks = _VERSION_SPECS[version]
    bits: list[int] = []

    def push(val: int, width: int):
        for shift in range(width - 1, -1, -1):
            bits.append((val >> shift) & 1)

    # Mode 0100 (Byte), char count (8 bits for versions 1-9)
    push(0b0100, 4)
    push(length, 8)
    for b in payload_bytes:
        push(b, 8)

    max_bits = data_cap * 8
    terminator = min(4, max_bits - len(bits))
    push(0, terminator)
    while len(bits) % 8 != 0:
        bits.append(0)

    codewords = []
    for i in range(0, len(bits), 8):
        byte_val = 0
        for b in bits[i:i + 8]:
            byte_val = (byte_val << 1) | b
        codewords.append(byte_val)

    pad_bytes = [0xEC, 0x11]
    pad_idx = 0
    while len(codewords) < data_cap:
        codewords.append(pad_bytes[pad_idx % 2])
        pad_idx += 1

    # Split into equal blocks (versions 1-6 Level L always divide evenly)
    blk_size = data_cap // num_blocks
    data_blocks = [codewords[i * blk_size:(i + 1) * blk_size] for i in range(num_blocks)]
    ec_blocks = [_rs_remainder(blk, ec_per_blk) for blk in data_blocks]

    interleaved = []
    for i in range(blk_size):
        for blk in data_blocks:
            interleaved.append(blk[i])
    for i in range(ec_per_blk):
        for eblk in ec_blocks:
            interleaved.append(eblk[i])
    return version, interleaved


def _format_bits(mask: int) -> int:
    # ECC Level L = 01, 5-bit data followed by 10 BCH bits mod x^10 + x^8 + x^5 + x^4 + x^2 + x + 1 (0x537)
    data = (0b01 << 3) | mask
    rem = data << 10
    while rem.bit_length() >= 11:
        rem ^= 0x537 << (rem.bit_length() - 11)
    return ((data << 10) | rem) ^ 0x5412


def _build_matrix(payload: str) -> list[list[bool]]:
    version, codewords = _encode_data(payload.encode('utf-8'))
    size = 17 + 4 * version
    modules = [[False] * size for _ in range(size)]
    is_func = [[False] * size for _ in range(size)]

    def set_func(r: int, c: int, val: bool):
        if 0 <= r < size and 0 <= c < size:
            modules[r][c] = val
            is_func[r][c] = True

    def draw_finder(top: int, left: int):
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = top + dr, left + dc
                if not (0 <= r < size and 0 <= c < size):
                    continue
                if dr in (-1, 7) or dc in (-1, 7):
                    set_func(r, c, False)
                else:
                    on = dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4)
                    set_func(r, c, on)

    draw_finder(0, 0)
    draw_finder(0, size - 7)
    draw_finder(size - 7, 0)

    # Alignment patterns
    apos = _ALIGNMENT_POSITIONS[version]
    for ar in apos:
        for ac in apos:
            # Skip corners occupied by finder patterns
            if (ar < 9 and ac < 9) or (ar < 9 and ac > size - 10) or (ar > size - 10 and ac < 9):
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    on = abs(dr) == 2 or abs(dc) == 2 or (dr == 0 and dc == 0)
                    set_func(ar + dr, ac + dc, on)

    # Timing patterns
    for i in range(8, size - 8):
        val = (i % 2 == 0)
        if not is_func[6][i]:
            set_func(6, i, val)
        if not is_func[i][6]:
            set_func(i, 6, val)

    # Dark module & reserve format info areas
    set_func(size - 8, 8, True)
    for i in range(9):
        if not is_func[8][i]:
            set_func(8, i, False)
        if not is_func[i][8]:
            set_func(i, 8, False)
    for i in range(8):
        set_func(8, size - 1 - i, False)
        if i < 7:
            set_func(size - 1 - i, 8, False)

    # Place data bits in zigzag
    bit_stream = []
    for cw in codewords:
        for s in range(7, -1, -1):
            bit_stream.append((cw >> s) & 1)

    bit_idx = 0
    upward = True
    col = size - 1
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(size - 1, -1, -1) if upward else range(size)
        for r in rows:
            for dc in (0, -1):
                c = col + dc
                if not is_func[r][c]:
                    bit = bit_stream[bit_idx] if bit_idx < len(bit_stream) else 0
                    modules[r][c] = bool(bit)
                    bit_idx += 1
        upward = not upward
        col -= 2

    # Choose best mask (minimum penalty across masks 0-7)
    def mask_cond(m: int, r: int, c: int) -> bool:
        if m == 0:
            return (r + c) % 2 == 0
        if m == 1:
            return r % 2 == 0
        if m == 2:
            return c % 3 == 0
        if m == 3:
            return (r + c) % 3 == 0
        if m == 4:
            return (r // 2 + c // 3) % 2 == 0
        if m == 5:
            return ((r * c) % 2 + (r * c) % 3) == 0
        if m == 6:
            return ((r * c) % 2 + (r * c) % 3) % 2 == 0
        return ((r + c) % 2 + (r * c) % 3) % 2 == 0

    def apply_mask_and_format(m: int) -> list[list[bool]]:
        grid = [row[:] for row in modules]
        for r in range(size):
            for c in range(size):
                if not is_func[r][c] and mask_cond(m, r, c):
                    grid[r][c] = not grid[r][c]
        fmt = _format_bits(m)
        # ISO/IEC 18004 format information: bit 14 (MSB) -> bit 0 (LSB)
        coords1 = [
            (8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8),
            (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8),
        ]
        coords2 = [
            (size - 1, 8), (size - 2, 8), (size - 3, 8), (size - 4, 8),
            (size - 5, 8), (size - 6, 8), (size - 7, 8),
            (8, size - 8), (8, size - 7), (8, size - 6), (8, size - 5),
            (8, size - 4), (8, size - 3), (8, size - 2), (8, size - 1),
        ]
        for idx in range(15):
            val = bool((fmt >> (14 - idx)) & 1)
            r1, c1 = coords1[idx]
            r2, c2 = coords2[idx]
            grid[r1][c1] = val
            grid[r2][c2] = val
        return grid

    def penalty(grid: list[list[bool]]) -> int:
        score = 0
        for r in range(size):
            run = 1
            for c in range(1, size):
                if grid[r][c] == grid[r][c - 1]:
                    run += 1
                    if run == 5:
                        score += 3
                    elif run > 5:
                        score += 1
                else:
                    run = 1
        for c in range(size):
            run = 1
            for r in range(1, size):
                if grid[r][c] == grid[r - 1][c]:
                    run += 1
                    if run == 5:
                        score += 3
                    elif run > 5:
                        score += 1
                else:
                    run = 1
        for r in range(size - 1):
            for c in range(size - 1):
                v = grid[r][c]
                if grid[r][c + 1] == v and grid[r + 1][c] == v and grid[r + 1][c + 1] == v:
                    score += 3
        return score

    best_grid = None
    best_score = 10**9
    for m in range(8):
        cand = apply_mask_and_format(m)
        sc = penalty(cand)
        if sc < best_score:
            best_score = sc
            best_grid = cand
    return best_grid


def generate_qr_svg(payload: str, box_size: int = 5, border: int = 4) -> str:
    """Return a clean self-contained SVG string encoding `payload`."""
    grid = _build_matrix(payload)
    n = len(grid)
    dim = (n + border * 2) * box_size
    rects = []
    for r, row in enumerate(grid):
        for c, cell in enumerate(row):
            if cell:
                x = (c + border) * box_size
                y = (r + border) * box_size
                rects.append(f'<rect x="{x}" y="{y}" width="{box_size}" height="{box_size}"/>')
    paths = ''.join(rects)
    title = escape(payload)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {dim} {dim}" '
        f'width="{dim}" height="{dim}" role="img" aria-label="QR Verification: {title}">'
        f'<rect width="100%" height="100%" fill="#ffffff"/>'
        f'<g fill="#0f172a">{paths}</g>'
        f'</svg>'
    )
