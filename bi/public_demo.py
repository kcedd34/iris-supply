"""Read-only demo mode: the Public role may read every dataset, so the dashboard renders without a login."""
from superset.app import create_app

app = create_app()
with app.app_context():
    from superset import db, security_manager as sm

    role = sm.find_role("Public")
    perm = sm.find_permission_view_menu("all_datasource_access", "all_datasource_access")
    if role and perm and perm not in role.permissions:
        role.permissions.append(perm)
        db.session.commit()
    print("Public role can read all datasets")
