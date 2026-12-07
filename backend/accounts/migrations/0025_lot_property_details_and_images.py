from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [('accounts', '0024_blueprintlot_description')]
    operations = [
        migrations.AddField(model_name='lot', name='street', field=models.CharField(blank=True, default='', max_length=255)),
        migrations.AddField(model_name='lot', name='property_type', field=models.CharField(blank=True, choices=[('vacant_lot', 'Vacant Lot'), ('house', 'House')], default='', max_length=20)),
        migrations.AddField(model_name='blueprintlot', name='street', field=models.CharField(blank=True, default='', max_length=255)),
        migrations.AddField(model_name='blueprintlot', name='property_type', field=models.CharField(blank=True, choices=[('vacant_lot', 'Vacant Lot'), ('house', 'House')], default='', max_length=20)),
        migrations.CreateModel(name='BlueprintLotImage', fields=[
            ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
            ('storage_path', models.TextField()), ('image_url', models.TextField()), ('uploaded_at', models.DateTimeField(auto_now_add=True)),
            ('lot', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='images', to='accounts.blueprintlot')),
        ], options={'ordering': ['uploaded_at', 'id']}),
    ]
