"""
PDF and CSV parsing utilities for marksheet imports.
Supports DBIT Autonomous multi-page PDF marksheets (SEM : 7B, Sub Code: BCS701,
T1/T2/T3, Out of 40 M, Out of 15 M, Project+Assign(10), Practical Total Marks(25),
Total out of 50), wrapped/multi-row headers, blank/AB/ABSENT cells, and continuation pages.
"""
import csv
import io
import re
from typing import List, Dict, Any, Optional

try:
    import pdfplumber
except ImportError:
    pdfplumber = None


COLUMN_MAP = {
    'usn': 'usn', 'USN': 'usn', 'Usn': 'usn',
    'student_usn': 'usn', 'StudentUSN': 'usn', 'STUDENT USN': 'usn', 'University USN': 'usn',
    'name': 'name', 'Name': 'name', 'NAME': 'name', 'Student Name': 'name',
    'STUDENT NAME': 'name', 'Student_Name': 'name',
    'T1': 'ia1', 'IA1': 'ia1', 'IA-1': 'ia1', 'IA 1': 'ia1',
    'TEST1': 'ia1', 'Test 1': 'ia1', 'CIE1': 'ia1', 'CIE-1': 'ia1',
    'T2': 'ia2', 'IA2': 'ia2', 'IA-2': 'ia2', 'IA 2': 'ia2',
    'TEST2': 'ia2', 'Test 2': 'ia2', 'CIE2': 'ia2', 'CIE-2': 'ia2',
    'T3': 'ia3', 'IA3': 'ia3', 'IA-3': 'ia3', 'IA 3': 'ia3',
    'TEST3': 'ia3', 'Test 3': 'ia3', 'CIE3': 'ia3', 'CIE-3': 'ia3',
    'Assignment': 'assignment', 'ASSIGNMENT': 'assignment', 'Assign': 'assignment',
    'ASSIGN': 'assignment', 'Project+Assign': 'assignment', 'Assign+Project': 'assignment',
    'Project': 'project', 'PROJECT': 'project', 'Proj': 'project',
    'Lab': 'lab', 'LAB': 'lab', 'Lab Marks': 'lab',
    'Practical': 'practical', 'PRACTICAL': 'practical',
    'External': 'external', 'EXTERNAL': 'external', 'SEE': 'external',
    'see': 'external', 'Ext': 'external', 'EXT': 'external',
    'Total': 'total', 'TOTAL': 'total', 'CIE': 'total_internal',
}

USN_PATTERN = re.compile(r'^\d[A-Z]{2}\d{2}[A-Z]{2,4}\d{2,3}$', re.IGNORECASE)


def _compact_header(col: str) -> str:
    """Lowercase and remove whitespace/punctuation to match narrow wrapped PDF headers."""
    return re.sub(r'[^a-z0-9+]', '', (col or '').lower())


def normalize_column(col: str) -> str:
    raw = re.sub(r'\s+', ' ', (col or '').replace('\n', ' ')).strip()
    if raw in COLUMN_MAP:
        return COLUMN_MAP[raw]
    for k, v in COLUMN_MAP.items():
        if k.lower() == raw.lower():
            return v

    compact = _compact_header(col)
    if compact in ('slno', 'sno', 'sl'):
        return 'sl_no'
    if compact in ('usn', 'studentusn', 'universityusn'):
        return 'usn'
    if compact in ('studentname', 'name'):
        return 'name'
    if compact in ('t1', 'ia1', 'test1', 'cie1'):
        return 'ia1'
    if compact in ('t2', 'ia2', 'test2', 'cie2'):
        return 'ia2'
    if compact in ('t3', 'ia3', 'test3', 'cie3'):
        return 'ia3'
    if 'project' in compact and ('assign' in compact or 'assig' in compact):
        return 'assignment'
    if 'assign' in compact or 'assig' in compact:
        return 'assignment'
    if compact.startswith('proj'):
        return 'project'
    if 'pract' in compact:
        return 'lab'
    if compact.startswith('lab'):
        return 'lab'
    if 'outof40' in compact or '40m' in compact:
        return 'ia_avg_40'
    if 'outof15' in compact or '15m' in compact:
        return 'ia_15'
    if 'theorytotal' in compact:
        return 'theory_25'
    if 'totaloutof50' in compact or 'total50' in compact:
        return 'pdf_total'
    if compact in ('external', 'see', 'ext'):
        return 'external'
    return raw.lower().replace(' ', '_').replace('-', '_')


def parse_score_cell(val: Any):
    """Return (float_or_None, is_absent_bool)."""
    if val is None:
        return None, False
    s = str(val).strip().upper()
    if s in ('AB', 'ABSENT', 'A'):
        return None, True
    if s in ('', 'NA', 'N/A', '-', '--'):
        return None, False
    try:
        return float(s), False
    except (ValueError, TypeError):
        return None, False


def _merge_header_rows(rows: List[List[str]]) -> List[str]:
    """Merge multi-row table headers column-by-column into canonical header names."""
    max_len = max((len(r) for r in rows), default=0)
    merged = []
    known = {
        'sl_no', 'usn', 'name', 'ia1', 'ia2', 'ia3', 'assignment', 'project',
        'lab', 'practical', 'external', 'total', 'ia_avg_40', 'ia_15', 'theory_25', 'pdf_total',
    }
    for col_idx in range(max_len):
        parts = [
            re.sub(r'\s+', ' ', (r[col_idx] or '').replace('\n', ' ')).strip()
            for r in rows if col_idx < len(r) and (r[col_idx] or '').strip()
        ]
        chosen = ''
        # Prefer explicit bottom sub-headers (like T1/T2/T3 or Out of 15 M),
        # or join wrapped multi-row fragments (like Proj + ect+Assign(10) -> Project+Assign(10))
        joined_tight = ''.join(parts)
        joined_spaced = ' '.join(parts)
        if len(parts) > 1 and normalize_column(joined_tight) in known:
            chosen = joined_tight
        elif len(parts) > 1 and normalize_column(joined_spaced) in known:
            chosen = joined_spaced
        else:
            for p in reversed(parts):
                if normalize_column(p) in known:
                    chosen = p
                    break
        if not chosen and parts:
            chosen = joined_spaced
        merged.append(chosen)
    return merged


def _row_has_usn_value(row: List[str]) -> bool:
    for cell in row:
        text = re.sub(r'\s+', ' ', (cell or '')).strip().upper()
        if USN_PATTERN.match(text):
            return True
    return False


def _is_header_row(row: List[str]) -> bool:
    if _row_has_usn_value(row):
        return False
    known_header_norms = {
        'sl_no', 'usn', 'name', 'ia1', 'ia2', 'ia3', 'assignment', 'project',
        'lab', 'practical', 'external', 'total', 'ia_avg_40', 'ia_15', 'theory_25', 'pdf_total',
    }
    count = 0
    for c in row:
        cleaned = (c or '').strip()
        if not cleaned:
            continue
        if normalize_column(cleaned) in known_header_norms:
            count += 1
    return count >= 1


def _is_banner_row(row: List[str]) -> bool:
    """Detect top banner rows inside bordered DBIT tables (e.g. 'SEM : 7B ...' or 'Faculty: ...')."""
    joined = ' '.join(re.sub(r'\s+', ' ', (c or '')).strip() for c in row if c).strip()
    if not joined:
        return True
    if _row_has_usn_value(row):
        return False
    if re.search(r'(?:SEM\s*:|Sub\s*Code\s*:|Sub\s*Name\s*:|Faculty\s*:|Department\s+of|DON\s+BOSCO)', joined, re.IGNORECASE):
        return True
    return False


def _detect_metadata(text: str, result: dict):
    """Auto-detect subject code, subject name, semester, section, max marks from PDF text."""
    sub_code_match = re.search(r'Sub(?:ject)?\s*Code\s*[:\-]?\s*([A-Z0-9]{4,12})', text, re.IGNORECASE)
    if sub_code_match:
        result['subject_code'] = sub_code_match.group(1).upper()
    else:
        code_match = re.search(r'\b(\d{2}[A-Z]{2,4}\d{2,3}|[A-Z]{2,5}\d{3,4}[A-Z]?)\b', text)
        if code_match:
            result['subject_code'] = code_match.group(1).upper()

    sub_name_match = re.search(r'Sub(?:ject)?\s*Name\s*[:\-]?\s*([^\n\r]+)', text, re.IGNORECASE)
    if sub_name_match:
        result['subject_name'] = sub_name_match.group(1).strip()
    elif result.get('subject_code'):
        after_code = re.search(
            rf'{re.escape(result["subject_code"])}\s*[-–:]?\s*([A-Za-z0-9 &,/()-]{{4,60}})',
            text
        )
        if after_code:
            result['subject_name'] = after_code.group(1).strip().split('\n')[0].strip()

    sem_sec_match = re.search(r'(?:Semester|Sem)\s*[:\-]?\s*([1-8])\s*([A-D])?\b', text, re.IGNORECASE)
    if sem_sec_match:
        result['semester'] = int(sem_sec_match.group(1))
        if sem_sec_match.group(2):
            result['section'] = sem_sec_match.group(2).upper()

    sec_match = re.search(r'(?:Section|Sec)\s*[:\-]?\s*([A-D])\b', text, re.IGNORECASE)
    if sec_match:
        result['section'] = sec_match.group(1).upper()

    max_int_match = re.search(r'(?:Max\.?\s*(?:CIE|Internal)|CIE\s*Max)[:\s]*(\d{2,3})', text, re.IGNORECASE)
    if max_int_match:
        result['max_marks']['internal'] = int(max_int_match.group(1))

    max_ext_match = re.search(r'(?:Max\.?\s*(?:SEE|External)|SEE\s*Max)[:\s]*(\d{2,3})', text, re.IGNORECASE)
    if max_ext_match:
        result['max_marks']['external'] = int(max_ext_match.group(1))


def _parse_data_row(row: List[str], headers: List[str]) -> Optional[dict]:
    if len(row) < len(headers):
        row = row + [''] * (len(headers) - len(row))

    data = {'absent_fields': []}
    for i, header in enumerate(headers):
        if i >= len(row):
            continue
        cell = re.sub(r'\s+', ' ', row[i]).strip()
        if header == 'usn':
            data['usn'] = re.sub(r'\s+', '', cell).upper()
        elif header == 'name':
            data['name'] = cell
        elif header in ('ia1', 'ia2', 'ia3', 'assignment', 'project',
                        'lab', 'practical', 'external', 'total', 'pdf_total'):
            val, is_ab = parse_score_cell(cell)
            if header == 'pdf_total':
                data['pdf_total'] = val
            else:
                data[header] = val
                if is_ab:
                    data['absent_fields'].append(header)

    usn = data.get('usn', '')
    if not usn or not USN_PATTERN.match(usn):
        return None
    return data


def _extract_by_word_columns(pdf) -> List[dict]:
    """Coordinate-based fallback for PDFs whose grid borders prevent extract_tables() alignment."""
    rows_out = []
    col_centers = {}

    for page in pdf.pages:
        words = page.extract_words(use_text_flow=False) or []
        if not words:
            continue

        # Locate T1, T2, T3 centers and header y band
        t1_w = next((w for w in words if w['text'].strip().upper() == 'T1'), None)
        t2_w = next((w for w in words if w['text'].strip().upper() == 'T2'), None)
        t3_w = next((w for w in words if w['text'].strip().upper() == 'T3'), None)
        if t1_w and t2_w and t3_w:
            col_centers['ia1'] = (t1_w['x0'] + t1_w['x1']) / 2
            col_centers['ia2'] = (t2_w['x0'] + t2_w['x1']) / 2
            col_centers['ia3'] = (t3_w['x0'] + t3_w['x1']) / 2

            # Estimate Project+Assign and Practical columns to the right of T3
            assign_w = [w for w in words if 'assign' in w['text'].lower() or 'proj' in w['text'].lower() or 'gn(1' in w['text'].lower()]
            if assign_w:
                col_centers['assignment'] = sum((w['x0'] + w['x1']) / 2 for w in assign_w) / len(assign_w)
            pract_w = [w for w in words if 'practi' in w['text'].lower() or 's(25)' in w['text'].lower()]
            if pract_w:
                col_centers['lab'] = sum((w['x0'] + w['x1']) / 2 for w in pract_w) / len(pract_w)

        if not col_centers:
            continue

        usn_words = sorted(
            [w for w in words if USN_PATTERN.match(re.sub(r'\s+', '', w['text']).upper())],
            key=lambda w: w['top']
        )
        name_x_min = max((w['x1'] for w in usn_words), default=120) + 2
        ia1_x_min = col_centers.get('ia1', 260) - 14

        for idx_u, uw in enumerate(usn_words):
            y_top = uw['top']
            next_y = usn_words[idx_u + 1]['top'] - 3 if idx_u + 1 < len(usn_words) else uw['bottom'] + 18
            row_words = [w for w in words if abs(w['top'] - y_top) <= 6]
            name_words = [
                w for w in words
                if (y_top - 6) <= w['top'] < min(next_y, y_top + 18)
                and name_x_min <= w['x0'] < ia1_x_min
            ]
            name_words.sort(key=lambda w: (round(w['top'] / 6), w['x0']))

            entry = {
                'usn': re.sub(r'\s+', '', uw['text']).upper(),
                'name': ' '.join(w['text'] for w in name_words).strip(),
                'absent_fields': [],
            }
            for field, cx in col_centers.items():
                candidates = [
                    w for w in row_words
                    if abs(((w['x0'] + w['x1']) / 2) - cx) <= 13
                ]
                if candidates:
                    best = min(candidates, key=lambda w: abs(((w['x0'] + w['x1']) / 2) - cx))
                    val, is_ab = parse_score_cell(best['text'])
                    entry[field] = val
                    if is_ab:
                        entry['absent_fields'].append(field)
                else:
                    entry[field] = None
            rows_out.append(entry)

    return rows_out


def extract_marks_from_pdf(file_bytes: bytes) -> Dict[str, Any]:
    """
    Extract USN-wise marks across all pages of DBIT Autonomous marksheet PDFs.
    Handles banner rows, multi-row wrapped headers (T1/T2/T3, Project+Assign(10),
    Practical Total Marks(25)), blank/AB cells, and multi-page tables.
    """
    if pdfplumber is None:
        raise ImportError("pdfplumber is required for PDF extraction.")

    result = {
        'subject_code': None,
        'subject_name': None,
        'semester': None,
        'section': None,
        'max_marks': {},
        'students': [],
        'headers': [],
        'warnings': [],
        'pages_processed': 0,
    }

    all_rows = []
    detected_headers = None

    with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
        result['pages_processed'] = len(pdf.pages)
        if pdf.pages:
            first_text = pdf.pages[0].extract_text() or ''
            _detect_metadata(first_text, result)

        for page in pdf.pages:
            tables = page.extract_tables() or []
            if not tables:
                tables = page.extract_tables({"vertical_strategy": "text", "horizontal_strategy": "text"}) or []

            for table in tables:
                if not table:
                    continue

                idx = 0
                while idx < len(table):
                    cleaned = [str(c).strip() if c else '' for c in table[idx]]
                    if all(c == '' or c == 'None' for c in cleaned):
                        idx += 1
                        continue

                    if _is_banner_row(cleaned):
                        idx += 1
                        continue

                    if _is_header_row(cleaned):
                        # Group consecutive header rows (e.g. T1/T2/T3 row + Sl.No/USN/Student Name row)
                        header_group = [cleaned]
                        j = idx + 1
                        while j < len(table) and j < idx + 4:
                            nxt = [str(c).strip() if c else '' for c in table[j]]
                            if all(c == '' or c == 'None' for c in nxt):
                                j += 1
                                continue
                            if _row_has_usn_value(nxt) or _is_banner_row(nxt):
                                break
                            if _is_header_row(nxt):
                                header_group.append(nxt)
                                j += 1
                            else:
                                break

                        merged = _merge_header_rows(header_group)
                        norm_merged = [normalize_column(c) for c in merged]
                        if 'usn' in norm_merged:
                            detected_headers = norm_merged
                            if not result['headers']:
                                result['headers'] = merged
                        elif detected_headers is None:
                            detected_headers = norm_merged
                            result['headers'] = merged
                        idx = j
                        continue

                    if detected_headers:
                        student_data = _parse_data_row(cleaned, detected_headers)
                        if student_data:
                            all_rows.append(student_data)
                    idx += 1

        if not all_rows:
            all_rows = _extract_by_word_columns(pdf)

    seen = set()
    for row in all_rows:
        usn = row.get('usn', '').upper()
        if usn and usn not in seen:
            seen.add(usn)
            result['students'].append(row)

    if not result['students']:
        result['warnings'].append('No student data could be extracted from the PDF.')

    return result


def parse_csv_marks(file_content: str, dry_run: bool = False) -> Dict[str, Any]:
    result = {
        'subject_code': None,
        'students': [],
        'headers': [],
        'warnings': [],
        'errors': [],
        'dry_run': dry_run,
    }

    reader = csv.DictReader(io.StringIO(file_content))
    if not reader.fieldnames:
        result['errors'].append('CSV file has no headers.')
        return result

    result['headers'] = list(reader.fieldnames)
    normalized_headers = {normalize_column(h): h for h in reader.fieldnames}

    if 'usn' not in normalized_headers:
        result['errors'].append('CSV must contain a USN column.')
        return result

    for row_num, row in enumerate(reader, start=2):
        student_data = {'absent_fields': []}
        for norm_key, orig_key in normalized_headers.items():
            val = (row.get(orig_key) or '').strip()
            if norm_key == 'usn':
                student_data['usn'] = val.upper()
            elif norm_key == 'name':
                student_data['name'] = val
            elif norm_key in ('ia1', 'ia2', 'ia3', 'assignment', 'project',
                              'lab', 'practical', 'external'):
                parsed_val, is_ab = parse_score_cell(val)
                student_data[norm_key] = parsed_val
                if is_ab:
                    student_data['absent_fields'].append(norm_key)

        if student_data.get('usn'):
            result['students'].append(student_data)
        else:
            result['warnings'].append(f'Row {row_num}: Missing USN, skipped.')

    return result


def generate_csv_template() -> str:
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        'USN', 'Name', 'IA1', 'IA2', 'IA3',
        'Assignment', 'Project', 'Lab', 'External'
    ])
    writer.writerow([
        '1DB21CS001', 'John Doe', '18', '16', '19',
        '8', '', '', '72'
    ])
    return output.getvalue()
