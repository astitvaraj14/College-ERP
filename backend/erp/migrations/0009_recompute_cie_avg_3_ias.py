from django.db import migrations


def recompute_all_cie_and_totals(apps, schema_editor):
    Mark = apps.get_model('erp', 'Mark')
    SystemConfig = apps.get_model('erp', 'SystemConfig')
    cfg = SystemConfig.objects.first()
    pass_cutoff = cfg.pass_cutoff if cfg else 40
    avg_cutoff = cfg.average_cutoff if cfg else 50
    above_avg_cutoff = cfg.above_average_cutoff if cfg else 60
    distinction_cutoff = cfg.distinction_cutoff if cfg else 75

    for m in Mark.objects.select_related('subject').all():
        ia_avg = ((m.ia1 or 0) + (m.ia2 or 0) + (m.ia3 or 0)) / 3.0
        cie = ia_avg
        for field in ['assignment', 'project', 'lab', 'practical']:
            val = getattr(m, field)
            if val is not None:
                cie += val
        max_int = (m.subject.max_internal if m.subject else None) or 50
        m.total_internal = round(min(cie, float(max_int)), 2)
        ext = m.external or 0
        m.total = (m.total_internal or 0) + ext

        max_ext = m.max_external or (m.subject.max_external if m.subject else None) or 100
        max_total = max_int + max_ext
        pct = (m.total / max_total * 100) if max_total > 0 else 0

        if pct >= distinction_cutoff:
            m.grade, m.grade_point, m.is_pass = 'O', 10.0, True
        elif pct >= above_avg_cutoff:
            m.grade, m.grade_point, m.is_pass = 'A+', 9.0, True
        elif pct >= avg_cutoff:
            m.grade, m.grade_point, m.is_pass = 'A', 8.0, True
        elif pct >= pass_cutoff:
            m.grade, m.grade_point, m.is_pass = 'B+', 7.0, True
        elif pct >= (pass_cutoff - 5):
            m.grade, m.grade_point, m.is_pass = 'B', 6.0, True
        elif pct >= (pass_cutoff - 10):
            m.grade, m.grade_point, m.is_pass = 'C', 5.0, True
        else:
            m.grade, m.grade_point, m.is_pass = 'F', 0.0, False
        m.save()


class Migration(migrations.Migration):

    dependencies = [
        ('erp', '0008_examseatallotment_uploaded_hall_ticket_and_more'),
    ]

    operations = [
        migrations.RunPython(recompute_all_cie_and_totals, migrations.RunPython.noop),
    ]
